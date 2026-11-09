import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import {
  CredentialCipher,
  CredentialsKeyInvalidError,
  CredentialsKeyMissingError,
  CredentialsUnreadableError,
} from '../instagram/credential-cipher';
import { InstagramGraphClient } from './instagram-graph.client';
import {
  InstagramGraphNotConfiguredException,
  InstagramGraphTokenInvalidException,
} from './instagram-graph.errors';

const KEYS = {
  token: 'instagram.graph.token',
  userId: 'instagram.graph.user_id',
  username: 'instagram.graph.username',
  tokenRefreshedAt: 'instagram.graph.token_refreshed_at',
  tokenExpiresAt: 'instagram.graph.token_expires_at',
  lastSyncAt: 'instagram.graph.last_sync_at',
  lastError: 'instagram.graph.last_error',
  // Отдельно от `last_error`: ту каждые 15 минут переписывает итог опроса, и
  // ошибка ночного продления исчезла бы из статуса к 04:15 — а это единственный
  // ранний сигнал, что токен доживёт свои 60 дней и всё остановится.
  refreshError: 'instagram.graph.refresh_error',
} as const;

// Аккаунт компании — тот же, на который проверяется подписка сотрудников.
const TARGET_USERNAME_KEY = 'subscription.target_username';

const DAY_MS = 24 * 60 * 60 * 1000;
// Продлеваем раз в неделю: токен живёт 60 дней, и недельный шаг оставляет
// запас на несколько пропущенных тиков (сервер выключен, Graph недоступен).
const REFRESH_AFTER_MS = 7 * DAY_MS;
// Первое продление после вставки — как только Meta его разрешит (токен старше
// суток): вставленный токен мог быть сгенерирован давно, и недельное ожидание
// дало бы ему умереть до первого продления, а срок всё это время был бы неизвестен.
const FIRST_REFRESH_AFTER_MS = DAY_MS;
const MS_PER_SECOND = 1000;

/** Что видит администратор. Сам токен сюда не попадает никогда. */
export interface InstagramGraphStatus {
  configured: boolean;
  userId: string | null;
  username: string | null;
  // ISO-время; null — значения нет.
  tokenRefreshedAt: string | null;
  // null до первого продления: срок токена из App Dashboard нам неизвестен.
  tokenExpiresAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  // Последняя неудача продления токена; null — продление в порядке.
  refreshError: string | null;
}

export type TokenRefreshResult = 'not-configured' | 'not-due' | 'refreshed';

/**
 * Исход прогона синхронизации:
 * `ok` — всё обновлено; `partial` — прогон дошёл до конца, но часть постов не
 * обновилась; `failed` — прогон прерван. Время последней синхронизации
 * сдвигается только у дошедших до конца прогонов.
 */
export type SyncOutcome =
  | { status: 'ok' }
  | { status: 'partial'; error: string }
  | { status: 'failed'; error: string };

/**
 * Токен официального Instagram API и сведения о нём в `app_setting`.
 *
 * Токен хранится только в шифре `CredentialCipher` (тот же ключ
 * `INSTAGRAM_CRED_KEY`, что у пароля автовхода). `SettingsService` не умеет
 * удалять, поэтому отсутствующее значение хранится как `''`.
 */
@Injectable()
export class InstagramGraphTokenService {
  private readonly logger = new Logger(InstagramGraphTokenService.name);
  // Сохранение токена и его продление идут строго по очереди. Иначе продление,
  // начатое со старым токеном, записало бы продлённый старый токен (или ошибку
  // его продления) поверх только что вставленного администратором. Бэкенд —
  // один процесс, поэтому очереди в памяти достаточно.
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly settings: SettingsService,
    private readonly cipher: CredentialCipher,
    private readonly client: InstagramGraphClient,
  ) {}

  // Токен не расшифровывается: статус обязан показываться и при сменённом
  // ключе шифра — иначе администратор не увидел бы, что токен вообще есть.
  getStatus(): InstagramGraphStatus {
    return {
      configured: this.read(KEYS.token) !== null,
      userId: this.read(KEYS.userId),
      username: this.read(KEYS.username),
      tokenRefreshedAt: this.read(KEYS.tokenRefreshedAt),
      tokenExpiresAt: this.read(KEYS.tokenExpiresAt),
      lastSyncAt: this.read(KEYS.lastSyncAt),
      lastError: this.read(KEYS.lastError),
      refreshError: this.read(KEYS.refreshError),
    };
  }

  requireToken(): string {
    const stored = this.read(KEYS.token);
    if (stored === null) throw new InstagramGraphNotConfiguredException();
    try {
      return this.cipher.decrypt(stored);
    } catch (error) {
      throw toCipherHttpError(error);
    }
  }

  /**
   * Сохраняет токен, вставленный администратором, проверив его вызовом `/me`.
   *
   * Недействительный токен здесь — ошибка ввода (400), а не недоступность
   * сервиса. Продление при сохранении не вызывается: Meta отказывает токенам
   * моложе 24 часов, поэтому срок остаётся неизвестным до первого продления.
   */
  save(token: string, now = new Date()): Promise<InstagramGraphStatus> {
    return this.exclusive(() => this.saveNow(token, now));
  }

  /**
   * Продлевает токен, если пора: первый раз — когда вставленному токену
   * исполнились сутки, дальше — раз в неделю.
   *
   * Ошибка продления записывается в `refresh_error` здесь же, внутри очереди:
   * записанная снаружи, она могла бы лечь уже поверх нового токена,
   * сохранённого в промежутке. Ошибка пробрасывается дальше — для лога.
   */
  refreshIfDue(now = new Date()): Promise<TokenRefreshResult> {
    return this.exclusive(() => this.refreshNow(now));
  }

  private async saveNow(
    token: string,
    now: Date,
  ): Promise<InstagramGraphStatus> {
    const encrypted = this.encrypt(token);

    let me: { userId: string; username: string };
    try {
      me = await this.client.getMe(token);
    } catch (error) {
      if (error instanceof InstagramGraphTokenInvalidException) {
        throw new BadRequestException(
          `Instagram отклонил токен: ${error.graphMessage}`,
        );
      }
      throw error;
    }

    const target = normalizeUsername(this.settings.get(TARGET_USERNAME_KEY));
    if (target && normalizeUsername(me.username) !== target) {
      throw new BadRequestException(
        `Токен выдан для @${me.username}, а аккаунт компании — @${target}. Сгенерируйте токен в аккаунте @${target}.`,
      );
    }

    await this.settings.setMany({
      [KEYS.token]: encrypted,
      [KEYS.userId]: me.userId,
      [KEYS.username]: me.username,
      [KEYS.tokenRefreshedAt]: now.toISOString(),
      [KEYS.tokenExpiresAt]: '',
      // Прежние ошибки относились к старому токену.
      [KEYS.lastError]: '',
      [KEYS.refreshError]: '',
    });
    return this.getStatus();
  }

  private async refreshNow(now: Date): Promise<TokenRefreshResult> {
    if (this.read(KEYS.token) === null) return 'not-configured';

    const refreshedAt = this.read(KEYS.tokenRefreshedAt);
    const age =
      refreshedAt === null
        ? Number.POSITIVE_INFINITY
        : now.getTime() - new Date(refreshedAt).getTime();
    // Срок неизвестен, пока токен ни разу не продлевался после вставки.
    const threshold =
      this.read(KEYS.tokenExpiresAt) === null
        ? FIRST_REFRESH_AFTER_MS
        : REFRESH_AFTER_MS;
    // Нечитаемая дата — повод продлить, а не пропустить: иначе токен тихо
    // доживёт до конца своих 60 дней.
    if (age < threshold) return 'not-due';

    try {
      const refreshed = await this.client.refreshToken(this.requireToken());
      await this.settings.setMany({
        [KEYS.token]: this.encrypt(refreshed.accessToken),
        [KEYS.tokenRefreshedAt]: now.toISOString(),
        [KEYS.tokenExpiresAt]: new Date(
          now.getTime() + refreshed.expiresIn * MS_PER_SECOND,
        ).toISOString(),
        [KEYS.refreshError]: '',
      });
    } catch (error) {
      await this.recordRefreshError(error);
      throw error;
    }
    return 'refreshed';
  }

  async recordSync(outcome: SyncOutcome, now = new Date()): Promise<void> {
    if (outcome.status === 'failed') {
      await this.settings.set(KEYS.lastError, outcome.error);
      return;
    }
    await this.settings.setMany({
      [KEYS.lastSyncAt]: now.toISOString(),
      [KEYS.lastError]: outcome.status === 'partial' ? outcome.error : '',
    });
  }

  // Ошибку продления держит отдельный ключ: итог опроса её не стирает, стирают
  // только успешное продление и сохранение нового токена. Сбой самой записи
  // логируется, но не подменяет исходную ошибку продления.
  private async recordRefreshError(error: unknown): Promise<void> {
    try {
      await this.settings.set(KEYS.refreshError, describe(error));
    } catch (recordError) {
      this.logger.error(
        `Не удалось записать ошибку продления в статус: ${describe(recordError)}`,
      );
    }
  }

  // Следующая операция стартует после завершения предыдущей, чем бы та ни
  // кончилась: упавшее продление не должно заклинить сохранение токена.
  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private read(key: string): string | null {
    const value = this.settings.get(key);
    return value ? value : null;
  }

  // Шифруем до записи: проблема с ключом валит запрос, а не оставляет токен
  // в таблице открытым текстом.
  private encrypt(token: string): string {
    try {
      return this.cipher.encrypt(token);
    } catch (error) {
      throw toCipherHttpError(error);
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeUsername(value: string | null): string {
  return (value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

/**
 * Ошибки шифра — голые `Error`, без перевода они дали бы 500. Это проблема
 * развёртывания или сменённого ключа, а не запроса, поэтому 503 с текстом,
 * который говорит администратору, что именно чинить.
 */
function toCipherHttpError(error: unknown): unknown {
  if (
    error instanceof CredentialsKeyMissingError ||
    error instanceof CredentialsKeyInvalidError
  ) {
    return new ServiceUnavailableException(error.message);
  }
  if (error instanceof CredentialsUnreadableError) {
    return new ServiceUnavailableException(
      'Сохранённый токен Instagram API не расшифровывается: сменился INSTAGRAM_CRED_KEY или значение повреждено. Вставьте токен заново.',
    );
  }
  return error;
}
