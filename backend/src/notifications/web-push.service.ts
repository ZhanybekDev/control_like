import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import webpush, { WebPushError } from 'web-push';
import { Repository, type EntityManager } from 'typeorm';
import { NotificationsConfig } from './notifications.config';
import { PushSubscription } from './push-subscription.entity';

const PUSH_SERVICE_DOMAINS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];
const PUSH_TTL_SECONDS = 12 * 60 * 60;
const PUSH_TIMEOUT_MS = 10_000;
const SUBSCRIPTION_LOCK = 1792440000;
const GONE_STATUSES = new Set([404, 410]);

export interface PushPayload {
  title: string;
  body: string;
  link: string;
  tag: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export interface DeliveryPerson {
  userId: number | null;
  accountId: number | null;
  chatId: string | null;
  pushEnabled: boolean;
}

export function browserBindingHash(token: unknown): string | null {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)
    ? createHash('sha256').update(token).digest('hex')
    : null;
}

export function isPushServiceEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === '443') &&
      PUSH_SERVICE_DOMAINS.some(
        (domain) =>
          url.hostname === domain || url.hostname.endsWith(`.${domain}`),
      )
    );
  } catch {
    return false;
  }
}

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
    if (vapid)
      webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    else this.logger.warn('VAPID_* не заданы — Web Push выключен');
  }

  get publicKey(): string | null {
    return this.config.vapid?.publicKey ?? null;
  }

  async people(
    userIds: number[] = [],
    accountIds: number[] = [],
    chatIds: string[] = [],
  ): Promise<DeliveryPerson[]> {
    return this.subscriptions.query<DeliveryPerson[]>(
      `
      SELECT u.id AS "userId", a.id AS "accountId", a."telegramChatId"::text AS "chatId",
        EXISTS(SELECT 1 FROM push_subscription p WHERE p."userId" = u.id) AS "pushEnabled"
      FROM "user" u
      FULL JOIN account a ON lower(btrim(COALESCE(a."telegramUsername", a.username))) = u.username
      WHERE (u.id IS NULL OR u."disabledAt" IS NULL) AND (a.id IS NULL OR a."isActive" = true) AND (u.id = ANY($1::int[]) OR a.id = ANY($2::int[]) OR a."telegramChatId"::text = ANY($3::text[]))
      ORDER BY (a."cabinetId" IS NULL), a.id NULLS LAST`,
      [userIds, accountIds, chatIds],
    );
  }

  async hasTelegram(userId: number): Promise<boolean> {
    return (
      this.config.telegramConfigured &&
      (await this.people([userId]))[0]?.chatId != null
    );
  }

  async state(
    userId: number,
    binding: string | null,
  ): Promise<{ notificationsEnabled: boolean; browserSubscribed: boolean }> {
    const [row] = await this.subscriptions.query<
      { notificationsEnabled: boolean; browserSubscribed: boolean }[]
    >(
      `
      SELECT notifications_enabled AS "notificationsEnabled",
        EXISTS(SELECT 1 FROM push_subscription WHERE "userId" = $1 AND "browserBinding" = $2) AS "browserSubscribed" FROM "user" WHERE id = $1`,
      [userId, binding],
    );
    return row;
  }

  async subscribe(
    userId: number,
    input: PushSubscriptionInput,
    binding: string | null = null,
  ): Promise<void> {
    if (!this.config.vapid) throw new Error('Web Push на сервере не настроен');
    await this.mutate(async (manager) => {
      const repo = manager.getRepository(PushSubscription);
      const previous = await repo.findOneBy({ endpoint: input.endpoint });
      await repo.upsert({ userId, ...input, browserBinding: binding }, [
        'endpoint',
      ]);
      return previous ? [userId, previous.userId] : [userId];
    });
  }

  async unsubscribe(
    userId: number,
    endpoint?: string,
    binding?: string | null,
  ): Promise<void> {
    if (!endpoint && !binding) return;
    await this.mutate(async (manager) => {
      const repo = manager.getRepository(PushSubscription);
      await repo.delete(
        endpoint ? { userId, endpoint } : { userId, browserBinding: binding! },
      );
      return [userId];
    });
  }

  async revokeBrowser(binding: string | null): Promise<void> {
    if (!binding) return;
    await this.mutate(async (manager) => {
      const repo = manager.getRepository(PushSubscription);
      const rows = await repo.findBy({ browserBinding: binding });
      await repo.delete({ browserBinding: binding });
      return rows.map((row) => row.userId);
    });
  }

  async send(
    userId: number,
    payload: PushPayload,
    pushSelected = false,
  ): Promise<number> {
    if (!this.config.vapid) return 0;
    const people = await this.people([userId]);
    if (
      people.length === 0 ||
      (!pushSelected &&
        this.config.telegramConfigured &&
        people[0].chatId !== null)
    )
      return 0;
    const targets = await this.subscriptions.find({ where: { userId } });
    const outcomes = await Promise.all(
      targets.map((target) => this.deliver(target, payload)),
    );
    return outcomes.filter(Boolean).length;
  }

  private async mutate(
    change: (manager: EntityManager) => Promise<number[]>,
  ): Promise<void> {
    await this.subscriptions.manager.transaction(async (manager) => {
      // Регистрации редки; один замок исключает гонку пересчёта при переносе между аккаунтами.
      await manager.query('SELECT pg_advisory_xact_lock($1)', [
        SUBSCRIPTION_LOCK,
      ]);
      const userIds = [...new Set(await change(manager))];
      if (userIds.length)
        await manager.query(
          `UPDATE "user" u SET notifications_enabled = EXISTS(SELECT 1 FROM push_subscription p WHERE p."userId" = u.id) WHERE u.id = ANY($1::int[])`,
          [userIds],
        );
    });
  }

  private async deliver(
    target: PushSubscription,
    payload: PushPayload,
  ): Promise<boolean> {
    try {
      const tag =
        Buffer.byteLength(payload.tag) > 128
          ? createHash('sha256').update(payload.tag).digest('base64url')
          : payload.tag;
      const neutral = {
        title: 'ССИ',
        body: '',
        link: '/',
        tag: `user-${target.userId}:${tag}`,
      };
      const notification = {
        ...payload,
        tag,
        title: payload.title.slice(0, 160),
        body: payload.body.slice(0, 400),
        userId: target.userId,
      };
      await webpush.sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        JSON.stringify({ ...neutral, notification }),
        {
          TTL: PUSH_TTL_SECONDS,
          urgency: 'high',
          timeout: PUSH_TIMEOUT_MS,
          topic: createHash('sha256')
            .update(neutral.tag)
            .digest('base64url')
            .slice(0, 32),
        },
      );
      try {
        await this.subscriptions.update(
          {
            id: target.id,
            userId: target.userId,
            p256dh: target.p256dh,
            auth: target.auth,
          },
          { lastSuccessAt: new Date() },
        );
      } catch (error) {
        this.logger.error(
          `Push подписке ${target.id} принят, но время доставки не записано`,
          error instanceof Error ? error.stack : String(error),
        );
      }
      return true;
    } catch (error) {
      if (
        error instanceof WebPushError &&
        GONE_STATUSES.has(error.statusCode)
      ) {
        await this.mutate(async (manager) => {
          await manager.getRepository(PushSubscription).delete({
            id: target.id,
            userId: target.userId,
            p256dh: target.p256dh,
            auth: target.auth,
          });
          return [target.userId];
        });
      } else {
        this.logger.warn(
          `Web Push подписке ${target.id} не доставлен (${error instanceof WebPushError ? error.statusCode : 'network/storage error'})`,
        );
      }
      return false;
    }
  }
}
