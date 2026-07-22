import { Injectable, Logger } from '@nestjs/common';
import { Observable, Subject, concat, of } from 'rxjs';
import { authenticator } from 'otplib';
import { SettingsService } from '../settings/settings.service';
import { InstagramService } from './instagram.service';
import { InstagramCredentialsService } from './instagram-credentials.service';
import { CredentialsUnreadableError } from './credential-cipher';
import { buildEncPassword, readySodium } from './instagram-password';
import {
  ACCEPT_LANGUAGE,
  ASBD_ID,
  DESKTOP_UA,
  WEB_API_BASE,
  WEB_APP_ID,
} from './device.constants';
import {
  InstagramLoginError,
  type LoginEvent,
  type LoginStep,
} from './instagram-login.types';

/** At most one automatic attempt per this window, however often status is polled. */
const LOGIN_COOLDOWN_MS = 10 * 60 * 1000;
/** After this many consecutive failures only a manual login runs again. */
const MAX_CONSECUTIVE_FAILURES = 3;

const GUARD_KEYS = {
  lastAttemptAt: 'instagram.login.last_attempt_at',
  failures: 'instagram.login.failures',
  blocked: 'instagram.login.blocked_reason',
} as const;

const REQUEST_TIMEOUT_MS = 15_000;
/** Whole-attempt deadline: a hung login must never pin the single slot. */
const LOGIN_ATTEMPT_TIMEOUT_MS = 60_000;

// Device cookies identify the browser across logins. Reusing them is the main
// lever against `checkpoint_required`; the session cookies must never be sent.
const DEVICE_COOKIES = ['mid', 'ig_did', 'datr'] as const;
// What checkConnection() requires before it calls a session configured.
const REQUIRED_COOKIES = ['sessionid', 'csrftoken', 'ds_user_id'] as const;

interface SharedData {
  publicKey: string;
  keyId: number;
  version: string;
}

interface Attempt {
  id: string;
  events: LoginEvent[];
  subject: Subject<LoginEvent>;
  promise: Promise<void>;
}

@Injectable()
export class InstagramLoginService {
  private readonly logger = new Logger(InstagramLoginService.name);
  private attempt: Attempt | null = null;
  private running = false;
  private counter = 0;

  // In-memory is the authority during the process's life: the slot claim and
  // the cooldown stamp have to be synchronous, and SettingsService.set is not.
  // The stored copy exists so a restart does not resume hammering a checkpointed
  // account — the exact thing the ceiling is for.
  private lastAttemptAt = 0;
  private consecutiveFailures = 0;
  private checkpointBlocked = false;
  private guardLoaded = false;
  // Guard writes are fire-and-forget but must land in the order they were made:
  // the stamp from start() and the block from fail() touch the same keys, and
  // unordered writes would let the earlier one erase a checkpoint block.
  private guardWrite: Promise<void> = Promise.resolve();

  constructor(
    private readonly instagram: InstagramService,
    private readonly credentials: InstagramCredentialsService,
    private readonly settings: SettingsService,
  ) {}

  isRunning(): boolean {
    return this.running;
  }

  /**
   * Claims the single attempt slot and starts a login. The claim is
   * synchronous — `running` flips before the first `await` — so two concurrent
   * callers cannot both pass the check.
   */
  /**
   * Runs a login only if the guards allow it, and never throws — it is called
   * from the status route, which must keep its own contract.
   *
   * A manual login ignores all three guards; this is the only caller they
   * apply to.
   */
  attemptAutomatic(): Promise<void> {
    this.loadGuard();

    if (this.running) return this.attempt?.promise ?? Promise.resolve();

    const status = this.credentials.getStatus();
    if (!status.username || !status.hasPassword) return Promise.resolve();
    if (this.checkpointBlocked) return Promise.resolve();
    if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      return Promise.resolve();
    }
    if (Date.now() - this.lastAttemptAt < LOGIN_COOLDOWN_MS) {
      return Promise.resolve();
    }

    this.start();
    return this.attempt?.promise ?? Promise.resolve();
  }

  start(): string {
    if (this.running) {
      throw new InstagramLoginError('unknown_response', 'вход уже выполняется');
    }
    this.running = true;
    // Stamped before the first await, so simultaneous status polls cannot both
    // pass the cooldown check.
    this.lastAttemptAt = Date.now();
    void this.persistGuard();

    this.counter += 1;
    const id = `login-${this.counter}`;
    const subject = new Subject<LoginEvent>();
    const attempt: Attempt = {
      id,
      events: [],
      subject,
      promise: Promise.resolve(),
    };
    this.attempt = attempt;

    attempt.promise = this.run(attempt);
    // The caller gets the id immediately; failures travel on the stream.
    attempt.promise.catch(() => undefined);

    return id;
  }

  /**
   * Replays what the current attempt has already recorded, then continues live.
   * Built synchronously so no event can slip between snapshot and subscribe.
   * Completes once the attempt is over, so a client is not left hanging.
   */
  stream(): Observable<LoginEvent> {
    if (!this.attempt) return of();
    const { events, subject } = this.attempt;
    return concat(of(...events), subject);
  }

  private emit(attempt: Attempt, event: Omit<LoginEvent, 'attemptId'>): void {
    const full: LoginEvent = { ...event, attemptId: attempt.id };
    attempt.events.push(full);
    attempt.subject.next(full);
  }

  private async run(attempt: Attempt): Promise<void> {
    const deadline = setTimeout(() => {
      // Fails the attempt loudly rather than leaving the slot held forever.
      this.fail(
        attempt,
        'verify',
        new InstagramLoginError('network', 'таймаут'),
      );
      attempt.subject.complete();
      this.running = false;
    }, LOGIN_ATTEMPT_TIMEOUT_MS);
    // A pending deadline must not hold the process open on shutdown.
    deadline.unref();

    try {
      await this.execute(attempt);
    } catch (error) {
      const failed = this.stepOf(error);
      this.fail(attempt, failed.step, failed.error);
    } finally {
      clearTimeout(deadline);
      // The attempt is not over until its guard state is durable: otherwise a
      // restart moments after a checkpoint would come back unblocked.
      await this.guardWrite;
      // Released before the stream closes, so a client that waits for the
      // terminal event never sees a slot that is still notionally held.
      this.running = false;
      attempt.subject.complete();
    }
  }

  private stepOf(error: unknown): {
    step: LoginStep;
    error: InstagramLoginError;
  } {
    if (error instanceof StepError) {
      return { step: error.step, error: error.cause };
    }
    return {
      step: 'verify',
      error: new InstagramLoginError(
        'unknown_response',
        error instanceof Error ? error.message : String(error),
      ),
    };
  }

  /** A manual login clears every automatic guard: the admin has just acted. */
  resetGuards(): void {
    this.consecutiveFailures = 0;
    this.checkpointBlocked = false;
    void this.persistGuard();
  }

  private loadGuard(): void {
    if (this.guardLoaded) return;
    this.guardLoaded = true;
    this.lastAttemptAt = Number(
      this.settings.get(GUARD_KEYS.lastAttemptAt) ?? 0,
    );
    this.consecutiveFailures = Number(
      this.settings.get(GUARD_KEYS.failures) ?? 0,
    );
    this.checkpointBlocked =
      this.settings.get(GUARD_KEYS.blocked) === 'checkpoint';
  }

  private persistGuard(): Promise<void> {
    const snapshot = {
      [GUARD_KEYS.lastAttemptAt]: String(this.lastAttemptAt),
      [GUARD_KEYS.failures]: String(this.consecutiveFailures),
      [GUARD_KEYS.blocked]: this.checkpointBlocked ? 'checkpoint' : '',
    };
    this.guardWrite = this.guardWrite.then(async () => {
      try {
        await this.settings.setMany(snapshot);
      } catch (error) {
        // The in-memory guard still holds for this process; losing the stored
        // copy only costs the ceiling across a restart, so it must never fail
        // a login.
        this.logger.error(
          `Could not persist the login guard: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    });
    return this.guardWrite;
  }

  private fail(
    attempt: Attempt,
    step: LoginStep,
    error: InstagramLoginError,
  ): void {
    // Reason and step only — never the credentials or a raw response body.
    this.logger.error(
      `Login attempt ${attempt.id} failed at ${step}: ${error.reason}`,
    );
    this.consecutiveFailures += 1;
    // Retrying a checkpoint is what escalates it to a ban, so this one stops
    // the automatic path outright until an admin intervenes.
    if (error.reason === 'checkpoint') this.checkpointBlocked = true;
    void this.persistGuard();
    this.emit(attempt, {
      step,
      state: 'failed',
      message: error.message,
      reason: error.reason,
      terminal: true,
    });
  }

  private async execute(attempt: Attempt): Promise<void> {
    const jar = new Map<string, string>();

    // 1. credentials
    this.emit(attempt, { step: 'credentials', state: 'running' });
    const secrets = await this.step('credentials', () => {
      try {
        return Promise.resolve(this.credentials.getSecrets());
      } catch (error) {
        if (error instanceof CredentialsUnreadableError) {
          throw new InstagramLoginError('credentials_unreadable');
        }
        throw error;
      }
    });
    if (!secrets.username || !secrets.password) {
      throw new StepError(
        'credentials',
        new InstagramLoginError('no_credentials'),
      );
    }
    this.emit(attempt, { step: 'credentials', state: 'done' });

    // 2. device — the encryption key, and a csrftoken for the login POST
    this.emit(attempt, { step: 'device', state: 'running' });
    const stored = this.instagram.getCookieValues();
    for (const name of DEVICE_COOKIES) {
      // Omitted entirely when unknown: `mid=` with an empty value is worse than
      // no cookie at all on a first-ever login.
      if (stored[name]) jar.set(name, stored[name]);
    }
    const shared = await this.step('device', () => this.fetchSharedData(jar));
    this.emit(attempt, { step: 'device', state: 'done' });

    // 3. encrypt
    this.emit(attempt, { step: 'encrypt', state: 'running' });
    const timestamp = Math.floor(Date.now() / 1000);
    const encPassword = await this.step('encrypt', async () => {
      await readySodium();
      return buildEncPassword({
        password: secrets.password as string,
        publicKey: shared.publicKey,
        keyId: shared.keyId,
        version: shared.version,
        timestamp,
      });
    });
    this.emit(attempt, { step: 'encrypt', state: 'done' });

    // 4. authenticate
    this.emit(attempt, { step: 'authenticate', state: 'running' });
    const login = await this.step('authenticate', () =>
      this.postLogin(jar, secrets.username as string, encPassword),
    );
    this.emit(attempt, { step: 'authenticate', state: 'done' });

    // 5. two_factor — only when Instagram asked for it
    if (login.twoFactorIdentifier) {
      this.emit(attempt, { step: 'two_factor', state: 'running' });
      if (!secrets.totpSeed) {
        throw new StepError(
          'two_factor',
          new InstagramLoginError('two_factor_unavailable'),
        );
      }
      await this.step('two_factor', () =>
        this.postTwoFactor(
          jar,
          secrets.username as string,
          login.twoFactorIdentifier as string,
          secrets.totpSeed as string,
        ),
      );
      this.emit(attempt, { step: 'two_factor', state: 'done' });
    }

    // 6. harvest — from the jar, which the device step also filled
    this.emit(attempt, { step: 'harvest', state: 'running' });
    const harvested = await this.step('harvest', () => {
      const missing = REQUIRED_COOKIES.filter((name) => !jar.get(name));
      if (missing.length > 0) {
        throw new InstagramLoginError('harvest_failed', missing.join(', '));
      }
      return Promise.resolve(Object.fromEntries(jar));
    });
    await this.instagram.updateCookieValues(harvested);
    this.emit(attempt, { step: 'harvest', state: 'done' });

    // 7. verify
    this.emit(attempt, { step: 'verify', state: 'running' });
    const status = await this.instagram.checkConnection();
    if (status.status !== 'ok' || !status.username) {
      throw new StepError(
        'verify',
        new InstagramLoginError(
          'verify_failed',
          status.status === 'ok' ? 'нет имени пользователя' : status.message,
        ),
      );
    }
    this.emit(attempt, {
      step: 'verify',
      state: 'done',
      message: status.username,
      terminal: true,
    });
    this.consecutiveFailures = 0;
    this.checkpointBlocked = false;
    void this.persistGuard();
    this.logger.log(`Login attempt ${attempt.id} succeeded`);
  }

  /** Tags whatever a step throws with the step it happened in. */
  private async step<T>(step: LoginStep, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof StepError) throw error;
      if (error instanceof InstagramLoginError)
        throw new StepError(step, error);
      throw new StepError(
        step,
        new InstagramLoginError(
          'network',
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  private async fetchSharedData(jar: Map<string, string>): Promise<SharedData> {
    const response = await this.request(
      `${WEB_API_BASE}/data/shared_data/`,
      { headers: this.headers(jar) },
      jar,
    );

    let body: {
      encryption?: { public_key?: string; key_id?: string; version?: string };
    };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new InstagramLoginError(
        'device_failed',
        `status ${response.status}`,
      );
    }

    const encryption = body.encryption;
    if (!encryption?.public_key || !encryption.key_id || !encryption.version) {
      throw new InstagramLoginError('device_failed', 'нет ключа в ответе');
    }
    return {
      publicKey: encryption.public_key,
      keyId: Number(encryption.key_id),
      version: encryption.version,
    };
  }

  private async postLogin(
    jar: Map<string, string>,
    username: string,
    encPassword: string,
  ): Promise<{ twoFactorIdentifier?: string }> {
    const response = await this.request(
      `${WEB_API_BASE}/api/v1/web/accounts/login/ajax/`,
      {
        method: 'POST',
        headers: {
          ...this.headers(jar),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          username,
          enc_password: encPassword,
          queryParams: '{}',
          optIntoOneTap: 'false',
        }).toString(),
      },
      jar,
    );

    return this.readLoginResponse(response);
  }

  private async readLoginResponse(
    response: Response,
  ): Promise<{ twoFactorIdentifier?: string }> {
    if (response.status === 429) {
      throw new InstagramLoginError('rate_limited');
    }

    let body: {
      authenticated?: boolean;
      user?: boolean;
      two_factor_required?: boolean;
      two_factor_info?: { two_factor_identifier?: string };
      message?: string;
      checkpoint_url?: string;
      status?: string;
    };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new InstagramLoginError(
        'unknown_response',
        `status ${response.status}`,
      );
    }

    const message = body.message ?? '';
    // Instagram's usual throttle arrives as HTTP 200 with this notice, not a 429.
    if (/wait a few minutes/i.test(message)) {
      throw new InstagramLoginError('rate_limited');
    }
    if (body.checkpoint_url || /checkpoint_required/i.test(message)) {
      throw new InstagramLoginError('checkpoint');
    }
    if (body.two_factor_required) {
      const identifier = body.two_factor_info?.two_factor_identifier;
      if (!identifier) {
        throw new InstagramLoginError('two_factor_failed', 'нет identifier');
      }
      return { twoFactorIdentifier: identifier };
    }
    // Checked before `authenticated`: Instagram returns both keys for an
    // unknown user, and `user: false` is the more precise of the two.
    if (body.user === false) {
      throw new InstagramLoginError('unknown_user');
    }
    if (body.authenticated === true) {
      return {};
    }
    if (body.authenticated === false) {
      throw new InstagramLoginError('bad_password');
    }
    throw new InstagramLoginError(
      'unknown_response',
      `status ${response.status}`,
    );
  }

  private async postTwoFactor(
    jar: Map<string, string>,
    username: string,
    identifier: string,
    seed: string,
  ): Promise<void> {
    // Generated immediately before the request: a code minted earlier in the
    // flow can fall outside its 30-second window in transit.
    // otplib does not validate the seed — it derives a code from whatever it is
    // given, so a malformed seed produces a plausible code that Instagram
    // rejects. The catch maps a future throw to the right reason rather than
    // letting it surface as a network error.
    let code: string;
    try {
      code = authenticator.generate(seed);
    } catch (error) {
      throw new InstagramLoginError(
        'two_factor_failed',
        error instanceof Error ? error.message : String(error),
      );
    }

    const response = await this.request(
      `${WEB_API_BASE}/api/v1/web/accounts/login/ajax/two_factor/`,
      {
        method: 'POST',
        headers: {
          ...this.headers(jar),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          username,
          identifier,
          verificationCode: code,
          queryParams: '{}',
          trust_signal: 'true',
        }).toString(),
      },
      jar,
    );

    let body: { authenticated?: boolean; message?: string };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new InstagramLoginError(
        'two_factor_failed',
        `status ${response.status}`,
      );
    }
    if (body.authenticated !== true) {
      throw new InstagramLoginError('two_factor_failed');
    }
  }

  /**
   * One fetch with a timeout, merging any `Set-Cookie` into the attempt jar.
   * `getSetCookie()` is required: `headers.get('set-cookie')` folds multiple
   * cookies into one comma-joined string and corrupts the harvest.
   */
  private async request(
    url: string,
    init: RequestInit,
    jar: Map<string, string>,
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new InstagramLoginError(
        'network',
        error instanceof Error ? error.message : String(error),
      );
    }

    for (const raw of response.headers.getSetCookie()) {
      const [pair] = raw.split(';');
      const index = pair.indexOf('=');
      if (index <= 0) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      // Instagram deletes a cookie by re-sending it empty; keep the jar honest.
      if (value.length === 0) jar.delete(name);
      else jar.set(name, value);
    }

    return response;
  }

  /**
   * Mirrors InstagramService.webHeaders minus the session cookies and the
   * WWW-claim: a dead session on a login request is what invites a challenge,
   * and a claim minted for the old session has no meaning here.
   */
  private headers(jar: Map<string, string>): Record<string, string> {
    const cookie = [...jar.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');

    return {
      'User-Agent': DESKTOP_UA,
      Accept: '*/*',
      'Accept-Language': ACCEPT_LANGUAGE,
      'X-IG-App-ID': WEB_APP_ID,
      'X-ASBD-ID': ASBD_ID,
      'X-CSRFToken': jar.get('csrftoken') ?? '',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${WEB_API_BASE}/accounts/login/`,
      Origin: WEB_API_BASE,
      ...(cookie ? { Cookie: cookie } : {}),
    };
  }
}

/** Internal: carries which step an error happened in. */
class StepError extends Error {
  constructor(
    readonly step: LoginStep,
    readonly cause: InstagramLoginError,
  ) {
    super(cause.message);
    this.name = 'StepError';
  }
}
