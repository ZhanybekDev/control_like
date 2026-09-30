import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import webpush, { WebPushError } from 'web-push';
import { Repository } from 'typeorm';
import { NotificationsConfig } from './notifications.config';
import { PushSubscription } from './push-subscription.entity';

/**
 * Push-сервисы браузеров. Подписку с чужим адресом не принимаем: сервер
 * будет слать на этот адрес запросы от своего имени, и произвольный адрес
 * превратил бы подписку в способ достучаться до внутренней сети (SSRF).
 */
const PUSH_SERVICE_DOMAINS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

// Push-сервис хранит уведомление, пока браузер не на связи. Через полдня
// «новое сообщение» уже не новость: человек увидит его в колокольчике.
const PUSH_TTL_SECONDS = 12 * 60 * 60;

// Отказы push-сервиса «такой подписки больше нет»: браузер её забыл.
const GONE_STATUSES = new Set([404, 410]);

export interface PushPayload {
  title: string;
  body: string;
  link: string;
  /** Уведомления с одним тегом заменяют друг друга: одна строка на тред. */
  tag: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export function isPushServiceEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    PUSH_SERVICE_DOMAINS.some(
      (domain) =>
        url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    )
  );
}

/**
 * Web Push — уведомления Chrome и других браузеров, когда вкладка сайта
 * спрятана или закрыта. Подписка — на каждый браузер, где человек нажал
 * «Включить»; мёртвые подписки удаляются по ответу push-сервиса.
 */
@Injectable()
export class WebPushService implements OnModuleInit {
  private readonly logger = new Logger(WebPushService.name);

  constructor(
    private readonly config: NotificationsConfig,
    @InjectRepository(PushSubscription)
    private readonly subscriptions: Repository<PushSubscription>,
  ) {}

  onModuleInit(): void {
    const vapid = this.config.vapid;
    if (!vapid) {
      this.logger.warn(
        'VAPID_* не заданы — Web Push выключен, кнопки включения на сайте нет',
      );
      return;
    }
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  }

  /** Публичный ключ для `pushManager.subscribe`; null — пуши выключены. */
  get publicKey(): string | null {
    return this.config.vapid?.publicKey ?? null;
  }

  /**
   * Адрес подписки принадлежит браузеру, а не человеку: вошёл на том же
   * компьютере другой сотрудник и включил уведомления — подписка переходит
   * к нему, иначе он получал бы чужие.
   */
  async subscribe(userId: number, input: PushSubscriptionInput): Promise<void> {
    await this.subscriptions
      .createQueryBuilder()
      .insert()
      .into(PushSubscription)
      .values({ userId, ...input })
      .orUpdate(['userId', 'p256dh', 'auth', 'userAgent'], ['endpoint'])
      .execute();
  }

  async unsubscribe(userId: number, endpoint: string): Promise<void> {
    await this.subscriptions.delete({ userId, endpoint });
  }

  /**
   * Во все браузеры человека. Не бросает: уведомление уже записано в
   * колокольчик, и сбой push-сервиса не должен ронять то, что его вызвало.
   */
  async send(userId: number, payload: PushPayload): Promise<void> {
    if (!this.config.vapid) return;
    const targets = await this.subscriptions.find({ where: { userId } });
    await Promise.all(targets.map((target) => this.deliver(target, payload)));
  }

  private async deliver(
    target: PushSubscription,
    payload: PushPayload,
  ): Promise<void> {
    try {
      await webpush.sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        JSON.stringify(payload),
        { TTL: PUSH_TTL_SECONDS, urgency: 'high', topic: topicOf(payload.tag) },
      );
      await this.subscriptions.update(
        { id: target.id },
        { lastSuccessAt: new Date() },
      );
    } catch (error) {
      if (
        error instanceof WebPushError &&
        GONE_STATUSES.has(error.statusCode)
      ) {
        await this.subscriptions.delete({ id: target.id });
        this.logger.log(
          `Подписка ${target.id} (пользователь ${target.userId}) больше не действует — удалена`,
        );
        return;
      }
      this.logger.warn(
        `Web Push подписке ${target.id} не доставлен: ${
          error instanceof WebPushError
            ? `${error.statusCode} ${error.body}`
            : error instanceof Error
              ? error.message
              : String(error)
        }`,
      );
    }
  }
}

// Topic push-сервиса — до 32 символов из base64url-алфавита. Уведомление с
// тем же topic, ещё не доставленное, заменяется новым, а не копится.
const TOPIC_MAX = 32;

function topicOf(tag: string): string {
  return tag.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, TOPIC_MAX);
}
