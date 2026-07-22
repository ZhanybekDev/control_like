import { Test, TestingModule } from '@nestjs/testing';
import sodium from 'libsodium-wrappers';
import { firstValueFrom, toArray } from 'rxjs';
import { SettingsService } from '../settings/settings.service';
import { InstagramService } from './instagram.service';
import { InstagramCredentialsService } from './instagram-credentials.service';
import { CredentialsUnreadableError } from './credential-cipher';
import { LoginAlreadyRunningError } from './instagram-login.types';
import { InstagramLoginService } from './instagram-login.service';
import { readySodium } from './instagram-password';
import { DESKTOP_UA } from './device.constants';
import type { LoginEvent, LoginReason } from './instagram-login.types';

const USERNAME = 'ssi.gp.bot';
const PASSWORD = 'tehvcT5=';
const SEED = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

interface Call {
  url: string;
  init: RequestInit;
}

function jsonResponse(
  body: unknown,
  init: { status?: number; cookies?: string[] } = {},
): Response {
  const response = new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
  if (init.cookies) {
    for (const cookie of init.cookies) {
      response.headers.append('set-cookie', cookie);
    }
  }
  return response;
}

describe('InstagramLoginService', () => {
  let service: InstagramLoginService;
  let calls: Call[];
  let publicKeyHex: string;

  const secrets = {
    username: USERNAME as string | null,
    password: PASSWORD as string | null,
    totpSeed: null as string | null,
  };
  const guardStore = new Map<string, string>();
  const settings = {
    get: jest.fn((key: string) => guardStore.get(key) ?? null),
    setMany: jest.fn((values: Record<string, string>) => {
      for (const [key, value] of Object.entries(values))
        guardStore.set(key, value);
      return Promise.resolve();
    }),
  };
  const credentials = {
    getSecrets: jest.fn(() => ({ ...secrets })),
    getStatus: jest.fn(() => ({
      username: secrets.username ?? '',
      hasPassword: secrets.password !== null,
      hasTotp: secrets.totpSeed !== null,
    })),
  };
  const instagram = {
    getCookieValues: jest.fn(() => ({
      sessionid: 'old-dead-session',
      csrftoken: '',
      ds_user_id: '',
      mid: 'stored-mid',
      ig_did: 'stored-igdid',
      datr: '',
      rur: '',
      dpr: '',
    })),
    updateCookieValues: jest.fn(() => Promise.resolve()),
    checkConnection: jest.fn(() =>
      Promise.resolve({ status: 'ok', username: USERNAME }),
    ),
  };

  beforeAll(async () => {
    await readySodium();
    const pair = sodium.crypto_box_keypair() as unknown as {
      publicKey: Uint8Array;
    };
    publicKeyHex = Buffer.from(pair.publicKey).toString('hex');
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    guardStore.clear();
    calls = [];
    secrets.username = USERNAME;
    secrets.password = PASSWORD;
    secrets.totpSeed = null;
    instagram.checkConnection.mockResolvedValue({
      status: 'ok',
      username: USERNAME,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstagramLoginService,
        { provide: InstagramService, useValue: instagram },
        { provide: InstagramCredentialsService, useValue: credentials },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();
    service = module.get(InstagramLoginService);
  });

  afterEach(() => jest.restoreAllMocks());

  /** Answers shared_data, then whatever the test says the login returns. */
  function stubFetch(...responses: Response[]): void {
    let index = 0;
    jest
      .spyOn(global, 'fetch')
      .mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
        const url = input as string;
        calls.push({ url, init: init ?? {} });
        if (url.includes('/data/shared_data/')) {
          return Promise.resolve(
            jsonResponse(
              {
                encryption: {
                  public_key: publicKeyHex,
                  key_id: '219',
                  version: '10',
                },
              },
              { cookies: ['csrftoken=fresh-token; Path=/'] },
            ),
          );
        }
        const next = responses[index];
        index = Math.min(index + 1, responses.length - 1);
        return Promise.resolve(next);
      });
  }

  const successfulLogin = () =>
    jsonResponse(
      { authenticated: true, user: true, status: 'ok' },
      {
        cookies: [
          'sessionid=new-session; Path=/',
          'ds_user_id=12345; Path=/',
          'rur="RVA,12345"; Path=/',
        ],
      },
    );

  // Mirrors the real client: POST /login first, then subscribe. The recorded
  // replay is what makes no event get lost in between.
  async function runToEnd(): Promise<LoginEvent[]> {
    service.start();
    return firstValueFrom(service.stream().pipe(toArray()));
  }

  function terminal(events: LoginEvent[]): LoginEvent {
    const last = events[events.length - 1];
    expect(last.terminal).toBe(true);
    return last;
  }

  async function expectReason(reason: LoginReason): Promise<LoginEvent> {
    const events = await runToEnd();
    const last = terminal(events);
    expect(last.state).toBe('failed');
    expect(last.reason).toBe(reason);
    return last;
  }

  describe('happy path', () => {
    it('should_walk_every_step_and_end_with_the_resolved_username', async () => {
      stubFetch(successfulLogin());
      const events = await runToEnd();

      expect(
        events.filter((e) => e.state === 'done').map((e) => e.step),
      ).toEqual([
        'credentials',
        'device',
        'encrypt',
        'authenticate',
        'harvest',
        'verify',
      ]);
      expect(terminal(events).message).toBe(USERNAME);
    });

    it('should_stamp_every_event_with_the_attempt_id', async () => {
      stubFetch(successfulLogin());
      const events = await runToEnd();
      expect(new Set(events.map((e) => e.attemptId)).size).toBe(1);
    });

    it('should_save_the_harvested_cookies', async () => {
      stubFetch(successfulLogin());
      await runToEnd();

      expect(instagram.updateCookieValues).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionid: 'new-session',
          ds_user_id: '12345',
          csrftoken: 'fresh-token',
          // Instagram quotes rur; storing it verbatim is what the API expects.
          rur: '"RVA,12345"',
        }),
      );
    });
  });

  describe('transport', () => {
    it('should_send_the_shared_device_fingerprint_and_no_session_cookie', async () => {
      stubFetch(successfulLogin());
      await runToEnd();

      const login = calls.find((c) => c.url.includes('/login/ajax/'));
      const headers = login?.init.headers as Record<string, string>;
      expect(headers['User-Agent']).toBe(DESKTOP_UA);
      expect(headers['X-CSRFToken']).toBe('fresh-token');
      expect(headers['X-IG-WWW-Claim']).toBeUndefined();
      expect(headers.Cookie).not.toContain('sessionid');
    });

    it('should_reuse_stored_device_cookies_and_omit_unknown_ones', async () => {
      stubFetch(successfulLogin());
      await runToEnd();

      const shared = calls.find((c) => c.url.includes('shared_data'));
      const cookie = (shared?.init.headers as Record<string, string>).Cookie;
      expect(cookie).toContain('mid=stored-mid');
      expect(cookie).toContain('ig_did=stored-igdid');
      // datr is empty in the store — it must be absent, not sent as `datr=`.
      expect(cookie).not.toContain('datr=');
    });

    it('should_read_multiple_set_cookie_headers_separately', async () => {
      stubFetch(successfulLogin());
      await runToEnd();
      // getSetCookie(), not headers.get('set-cookie') — the latter comma-joins
      // them into one string and corrupts the harvest.
      const saved = instagram.updateCookieValues.mock
        .calls[0][0] as unknown as Record<string, string>;
      expect(saved.sessionid).toBe('new-session');
      expect(saved.ds_user_id).toBe('12345');
    });
  });

  describe('response branches', () => {
    it('should_report_unknown_user_before_bad_password', async () => {
      // Instagram sends both keys for an unknown login; the precise one wins.
      stubFetch(jsonResponse({ user: false, authenticated: false }));
      await expectReason('unknown_user');
    });

    it('should_report_bad_password', async () => {
      stubFetch(jsonResponse({ user: true, authenticated: false }));
      await expectReason('bad_password');
    });

    it('should_report_checkpoint_from_a_checkpoint_url', async () => {
      stubFetch(jsonResponse({ checkpoint_url: '/challenge/' }));
      await expectReason('checkpoint');
    });

    it('should_report_rate_limited_for_http_429', async () => {
      stubFetch(jsonResponse({}, { status: 429 }));
      await expectReason('rate_limited');
    });

    it('should_report_rate_limited_for_the_200_wait_notice', async () => {
      // The common throttle is a 200 with this message, not a 429 — reading it
      // as a wrong password sends an admin off changing working credentials.
      stubFetch(
        jsonResponse({
          message: 'Please wait a few minutes before you try again.',
        }),
      );
      await expectReason('rate_limited');
    });

    it('should_report_unknown_response_for_anything_unrecognised', async () => {
      stubFetch(jsonResponse({ status: 'something_new' }));
      const last = await expectReason('unknown_response');
      expect(last.message).toContain('200');
    });

    it('should_report_device_failed_when_the_key_is_missing', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({}));
      await expectReason('device_failed');
    });

    it('should_report_network_when_the_request_throws', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNRESET'));
      await expectReason('network');
    });
  });

  describe('two factor', () => {
    const twoFactorRequired = () =>
      jsonResponse({
        two_factor_required: true,
        two_factor_info: { two_factor_identifier: 'tf-id-123' },
      });

    it('should_fail_without_a_seed_and_say_why', async () => {
      stubFetch(twoFactorRequired());
      const last = await expectReason('two_factor_unavailable');
      expect(last.message).toContain('SMS');
    });

    it('should_carry_the_identifier_captured_in_the_login_step', async () => {
      secrets.totpSeed = SEED;
      stubFetch(
        twoFactorRequired(),
        jsonResponse(
          { authenticated: true },
          {
            cookies: [
              'sessionid=new-session; Path=/',
              'ds_user_id=12345; Path=/',
            ],
          },
        ),
      );
      await runToEnd();

      const call = calls.find((c) => c.url.includes('/two_factor/'));
      const body = call?.init.body as string;
      expect(body).toContain('identifier=tf-id-123');
      expect(body).toContain('verificationCode=');
    });

    it('should_report_two_factor_failed_when_the_code_is_rejected', async () => {
      secrets.totpSeed = SEED;
      stubFetch(twoFactorRequired(), jsonResponse({ authenticated: false }));
      await expectReason('two_factor_failed');
    });

    it('should_post_a_six_digit_code', async () => {
      secrets.totpSeed = SEED;
      stubFetch(
        twoFactorRequired(),
        jsonResponse(
          { authenticated: true },
          {
            cookies: [
              'sessionid=new-session; Path=/',
              'ds_user_id=12345; Path=/',
            ],
          },
        ),
      );
      await runToEnd();

      const call = calls.find((c) => c.url.includes('/two_factor/'));
      const code = new URLSearchParams(call?.init.body as string).get(
        'verificationCode',
      );
      expect(code).toMatch(/^\d{6}$/);
    });

    it('should_surface_a_wrong_seed_as_a_rejected_code', async () => {
      // otplib derives a code from any input, so a malformed seed cannot be
      // caught locally — it shows up as Instagram refusing the code, and the
      // message has to point at the seed and the clock.
      secrets.totpSeed = 'WRONGSEEDWRONGSEED';
      stubFetch(twoFactorRequired(), jsonResponse({ authenticated: false }));
      const last = await expectReason('two_factor_failed');
      expect(last.message).toContain('время на сервере');
    });
  });

  describe('credentials and harvest', () => {
    it('should_fail_without_credentials_and_touch_no_network', async () => {
      secrets.password = null;
      const fetchSpy = jest.spyOn(global, 'fetch');
      await expectReason('no_credentials');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should_distinguish_unreadable_credentials_from_absent_ones', async () => {
      credentials.getSecrets.mockImplementationOnce(() => {
        throw new CredentialsUnreadableError();
      });
      await expectReason('credentials_unreadable');
    });

    it('should_fail_the_harvest_when_a_required_cookie_is_missing', async () => {
      // No ds_user_id: checkConnection would call the session unconfigured.
      stubFetch(
        jsonResponse(
          { authenticated: true },
          { cookies: ['sessionid=new-session; Path=/'] },
        ),
      );
      const last = await expectReason('harvest_failed');
      expect(last.message).toContain('ds_user_id');
    });

    it('should_harvest_a_csrftoken_the_login_response_never_resent', async () => {
      // csrftoken arrives in the device step and is not re-sent by a login that
      // did not change it — harvesting from the login response alone would fail
      // a perfectly good login.
      stubFetch(successfulLogin());
      await runToEnd();

      const saved = instagram.updateCookieValues.mock
        .calls[0][0] as unknown as Record<string, string>;
      expect(saved.csrftoken).toBe('fresh-token');
    });

    it('should_fail_when_the_session_does_not_verify', async () => {
      stubFetch(successfulLogin());
      instagram.checkConnection.mockResolvedValue({ status: 'expired' });
      // A green checklist must never end on a dead session.
      await expectReason('verify_failed');
    });
  });

  describe('single flight', () => {
    it('should_refuse_a_second_attempt_while_one_runs', async () => {
      stubFetch(successfulLogin());
      service.start();
      const events = firstValueFrom(service.stream().pipe(toArray()));

      expect(service.isRunning()).toBe(true);
      // A local concurrency refusal, not an Instagram response.
      expect(() => service.start()).toThrow(LoginAlreadyRunningError);

      await events;
      expect(service.isRunning()).toBe(false);
    });

    it('should_replay_recorded_events_to_a_late_subscriber', async () => {
      stubFetch(successfulLogin());
      await runToEnd();

      // Subscribing after the attempt finished replays and completes rather
      // than hanging the connection open.
      const replayed = await firstValueFrom(service.stream().pipe(toArray()));
      expect(replayed.length).toBeGreaterThan(0);
      expect(replayed[replayed.length - 1].terminal).toBe(true);
    });
  });

  it('should_never_put_a_secret_in_an_event', async () => {
    secrets.totpSeed = SEED;
    stubFetch(
      jsonResponse({
        two_factor_required: true,
        two_factor_info: { two_factor_identifier: 'tf-id' },
      }),
      jsonResponse({ authenticated: false }),
    );
    const events = await runToEnd();

    const serialised = JSON.stringify(events);
    expect(serialised).not.toContain(PASSWORD);
    expect(serialised).not.toContain(SEED);
  });

  describe('automatic attempts', () => {
    async function settle(): Promise<void> {
      await service.attemptAutomatic();
      // The stream completes a tick after the run resolves.
      await new Promise((resolve) => setImmediate(resolve));
    }

    it('should_log_in_when_nothing_blocks_it', async () => {
      stubFetch(successfulLogin());
      await settle();
      expect(instagram.updateCookieValues).toHaveBeenCalled();
    });

    it('should_do_nothing_without_credentials', async () => {
      secrets.password = null;
      const fetchSpy = jest.spyOn(global, 'fetch');
      await settle();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should_allow_only_one_attempt_inside_the_cooldown', async () => {
      stubFetch(successfulLogin());
      await settle();
      const afterFirst = instagram.updateCookieValues.mock.calls.length;

      await settle();
      expect(instagram.updateCookieValues.mock.calls.length).toBe(afterFirst);
    });

    it('should_run_once_when_two_polls_arrive_in_the_same_tick', async () => {
      stubFetch(successfulLogin());
      // The stamp and the slot claim are both synchronous, so the second caller
      // joins the in-flight attempt rather than starting a second login.
      const both = Promise.all([
        service.attemptAutomatic(),
        service.attemptAutomatic(),
      ]);
      await both;
      await new Promise((resolve) => setImmediate(resolve));

      expect(instagram.updateCookieValues).toHaveBeenCalledTimes(1);
    });

    it('should_stop_after_three_consecutive_failures', async () => {
      stubFetch(jsonResponse({ user: true, authenticated: false }));
      for (let i = 0; i < 3; i += 1) {
        guardStore.set('instagram.login.last_attempt_at', '0');

        await settle();
      }
      const attempts = calls.length;

      guardStore.set('instagram.login.last_attempt_at', '0');
      await settle();
      expect(calls.length).toBe(attempts);
    });

    it('should_stop_immediately_on_a_checkpoint', async () => {
      stubFetch(jsonResponse({ checkpoint_url: '/challenge/' }));
      await settle();
      const attempts = calls.length;

      // Retrying a checkpoint is what escalates it to a ban.
      guardStore.set('instagram.login.last_attempt_at', '0');
      await settle();
      expect(calls.length).toBe(attempts);
      expect(guardStore.get('instagram.login.blocked_reason')).toBe(
        'checkpoint',
      );
    });

    it('should_reload_the_block_from_settings_on_a_fresh_instance', async () => {
      guardStore.set('instagram.login.blocked_reason', 'checkpoint');
      const fetchSpy = jest.spyOn(global, 'fetch');
      // A restarted container must not resume hammering a checkpointed account.
      await settle();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should_let_a_manual_login_ignore_and_clear_the_guards', async () => {
      guardStore.set('instagram.login.blocked_reason', 'checkpoint');
      guardStore.set('instagram.login.failures', '5');
      stubFetch(successfulLogin());

      service.resetGuards();
      await runToEnd();

      expect(instagram.updateCookieValues).toHaveBeenCalled();
      expect(guardStore.get('instagram.login.blocked_reason')).toBe('');
      expect(guardStore.get('instagram.login.failures')).toBe('0');
    });

    it('should_clear_the_failure_count_after_a_success', async () => {
      guardStore.set('instagram.login.failures', '2');
      stubFetch(successfulLogin());
      await runToEnd();
      expect(guardStore.get('instagram.login.failures')).toBe('0');
    });
  });

  describe('attempt deadline', () => {
    // Several microtask turns: the flow reaches its first fetch only after the
    // credentials step and the sodium init have settled.
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    };

    it('should_fail_the_device_step_when_instagram_sends_no_csrftoken', async () => {
      // Proceeding would post an empty X-CSRFToken, draw a 403 and report it as
      // an unrecognised response instead of naming the cause.
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            encryption: { public_key: 'ab', key_id: '1', version: '10' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      const last = await expectReason('device_failed');
      expect(last.message).toContain('csrftoken');
    });

    it('should_abort_the_in_flight_request_when_the_deadline_passes', async () => {
      jest.useFakeTimers();
      let observed: AbortSignal | undefined;
      jest
        .spyOn(global, 'fetch')
        .mockImplementation((_input: RequestInfo | URL, init?: RequestInit) => {
          observed = init?.signal ?? undefined;
          // Never settles on its own: only the abort can end this attempt.
          return new Promise<Response>(() => undefined);
        });

      service.start();
      await flush();
      jest.advanceTimersByTime(60_000);

      expect(observed?.aborted).toBe(true);
      jest.useRealTimers();
    });

    it('should_not_let_a_timed_out_attempt_overwrite_a_newer_session', async () => {
      jest.useFakeTimers();
      let release: ((response: Response) => void) | undefined;
      jest
        .spyOn(global, 'fetch')
        .mockImplementation((input: RequestInfo | URL) => {
          const url = input as string;
          if (url.includes('shared_data')) {
            return Promise.resolve(
              jsonResponse(
                {
                  encryption: {
                    public_key: publicKeyHex,
                    key_id: '219',
                    version: '10',
                  },
                },
                { cookies: ['csrftoken=fresh-token; Path=/'] },
              ),
            );
          }
          // The login hangs past the deadline, then answers.
          return new Promise<Response>((resolve) => {
            release = resolve;
          });
        });

      service.start();
      await flush();
      jest.advanceTimersByTime(60_000);
      jest.useRealTimers();
      // The slot is handed back once the guard write settles, a microtask later.
      await new Promise((resolve) => setImmediate(resolve));

      // The slot is free again and the stale attempt is marked ended.
      expect(service.isRunning()).toBe(false);

      release?.(successfulLogin());
      await new Promise((resolve) => setImmediate(resolve));

      // Its harvest must not reach the shared cookie settings.
      expect(instagram.updateCookieValues).not.toHaveBeenCalled();
    });

    it('should_count_a_timed_out_attempt_once', async () => {
      jest.useFakeTimers();
      let release: ((response: Response) => void) | undefined;
      jest.spyOn(global, 'fetch').mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      );

      service.start();
      await flush();
      jest.advanceTimersByTime(60_000);
      jest.useRealTimers();
      await new Promise((resolve) => setImmediate(resolve));

      release?.(jsonResponse({}, { status: 500 }));
      await new Promise((resolve) => setImmediate(resolve));

      // The deadline and the late rejection are one failure, not two — three
      // strikes must mean three real failures.
      expect(guardStore.get('instagram.login.failures')).toBe('1');
    });
  });
});
