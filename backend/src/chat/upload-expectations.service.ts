import {
  GoneException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@redis/client';
import { randomUUID } from 'node:crypto';

export const UPLOAD_DRAFT_TTL_SECONDS = 24 * 60 * 60;
const REDIS_TIMEOUT_MS = 2_000;

export interface UploadExpectation {
  sha256: string | null;
  /** Не позволяет поздней очистке удалить состояние новой загрузки с тем же id. */
  token: string;
}

const FORGET_IF_SAME = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0`;

/** Временное заявление клиента. Проверенный sourceSha256 остаётся в PostgreSQL. */
@Injectable()
export class UploadExpectationsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(UploadExpectationsService.name);
  private readonly client;

  constructor(config: ConfigService) {
    this.client = createClient({
      url: config.getOrThrow<string>('REDIS_URL'),
      disableOfflineQueue: true,
      socket: { connectTimeout: REDIS_TIMEOUT_MS },
    });
    this.client.on('error', (error: Error) => {
      this.logger.error(`Redis загрузок: ${error.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    // Подключение восстанавливается в фоне; отказ Redis не выключает вход и чаты.
    // Команды при отсутствии соединения немедленно вернут 503, очереди повтора нет.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.client.connect(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Redis connection timeout')),
            REDIS_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      this.logger.warn(`Redis загрузок пока недоступен: ${String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  onModuleDestroy(): void {
    if (this.client.isOpen) this.client.destroy();
  }

  async remember(
    userId: number,
    id: string,
    sha256: string | undefined,
  ): Promise<UploadExpectation> {
    const state: UploadExpectation = {
      sha256: sha256 ?? null,
      token: randomUUID(),
    };
    try {
      await this.client
        .withCommandOptions({ timeout: REDIS_TIMEOUT_MS })
        .set(this.key(userId, id), JSON.stringify(state), {
          EX: UPLOAD_DRAFT_TTL_SECONDS,
        });
      return state;
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  async find(userId: number, id: string): Promise<UploadExpectation | null> {
    let value: string | null;
    try {
      value = await this.client
        .withCommandOptions({ timeout: REDIS_TIMEOUT_MS })
        .get(this.key(userId, id));
    } catch (error) {
      throw this.unavailable(error);
    }
    if (value === null) return null;
    try {
      const state = JSON.parse(value) as Partial<UploadExpectation> | null;
      if (
        !state ||
        typeof state.token !== 'string' ||
        !(
          state.sha256 === null ||
          (typeof state.sha256 === 'string' &&
            /^[a-f0-9]{64}$/.test(state.sha256))
        )
      ) {
        throw new Error('Invalid upload expectation');
      }
      return { sha256: state.sha256, token: state.token };
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  async require(userId: number, id: string): Promise<UploadExpectation> {
    const state = await this.find(userId, id);
    if (!state)
      throw new GoneException(
        'Срок проверки файла истёк. Прикрепите файл заново',
      );
    return state;
  }

  /** Только очистка после подтверждённого результата: TTL удалит запись при отказе Redis. */
  async forget(
    userId: number,
    id: string,
    state: UploadExpectation,
  ): Promise<void> {
    try {
      await this.client
        .withCommandOptions({ timeout: REDIS_TIMEOUT_MS })
        .eval(FORGET_IF_SAME, {
          keys: [this.key(userId, id)],
          arguments: [JSON.stringify(state)],
        });
    } catch (error) {
      this.logger.warn(
        `Не очищено временное состояние загрузки ${id}, действует TTL: ${String(error)}`,
      );
    }
  }

  /** Отмене файла проверка хеша не нужна, даже когда Redis недоступен. */
  async forCleanup(
    userId: number,
    id: string,
  ): Promise<UploadExpectation | null> {
    try {
      return await this.find(userId, id);
    } catch (error) {
      this.logger.warn(
        `Состояние отменяемой загрузки ${id} недоступно, действует TTL: ${String(error)}`,
      );
      return null;
    }
  }

  private key(userId: number, id: string): string {
    return `chat:upload:expectation:v1:${userId}:${id}`;
  }

  private unavailable(error: unknown): ServiceUnavailableException {
    this.logger.error('Ошибка состояния загрузки Redis', error);
    return new ServiceUnavailableException(
      'Проверка загрузки временно недоступна. Повторите попытку',
    );
  }
}
