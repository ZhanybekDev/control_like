import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Not, Repository } from 'typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import {
  toNotificationView,
  type NotificationPage,
} from './dto/notification.view';
import {
  EXTERNAL_MESSAGE_KIND,
  Notification,
  type NotificationKind,
} from './notification.entity';
import { NotificationsConfig } from './notifications.config';
import { WebPushService } from './web-push.service';

const PAGE_SIZE = 30;

// Назначенную задачу исполнитель получает в Telegram сразу (ChatTasksService),
// и дайджест продублировал бы её.
const DIGEST_KINDS: ReadonlySet<Notification['kind']> = new Set([
  'chat_message',
  'task_status',
]);

/** Строка колокольчика, ушедшая в Telegram-дайджест. */
export type DigestRow = Pick<
  Notification,
  'id' | 'userId' | 'kind' | 'title' | 'body' | 'link' | 'count'
>;

export interface NotificationInput {
  userId: number;
  kind: NotificationKind;
  /** null — событие не склеивается с соседними (назначенная задача). */
  groupKey: string | null;
  title: string;
  body: string;
  link: string;
  /**
   * Тред, к которому относится событие. Если человек смотрит в него прямо
   * сейчас — он уже всё видит, и уведомлять его некуда и незачем.
   */
  roomId?: number;
}

/**
 * Центр уведомлений: строка в колокольчике плюс доставка туда, где человек
 * сейчас есть.
 *
 * Общий вход для всех контуров — чат и задачи сейчас, договоры и КПД потом.
 * Контур решает, О ЧЁМ сказать; куда именно — решается здесь, по присутствию:
 * - смотрит в тред — никуда;
 * - вкладка на экране — событие в сокет, там его покажут тостом;
 * - ни одной вкладки на экране и Telegram не подключён — Web Push;
 * - не на связи вовсе — ещё и Telegram-дайджест через
 *   `CHAT_TG_DIGEST_DELAY_MIN`, если к тому времени не прочитает.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    private readonly realtime: RealtimeService,
    private readonly webPush: WebPushService,
    private readonly config: NotificationsConfig,
  ) {}

  async push(input: NotificationInput): Promise<void> {
    const presence = this.realtime.presence;
    if (
      input.roomId !== undefined &&
      presence.isViewingRoom(input.userId, input.roomId)
    ) {
      return;
    }

    const row = await this.upsert(input);
    this.realtime.toUser(input.userId, ServerEvent.NotificationNew, {
      notification: toNotificationView(row),
      unreadCount: await this.unreadCount(input.userId),
    });

    const telegramSelected =
      row.kind !== 'task_assigned' &&
      (await this.webPush.hasTelegram(input.userId));
    if (
      row.kind !== 'task_assigned' &&
      !telegramSelected &&
      !presence.hasVisible(input.userId)
    ) {
      void this.webPush
        .send(
          input.userId,
          {
            title: row.title,
            body: row.body,
            link: row.link,
            tag: row.groupKey ?? `notification-${row.id}`,
          },
          true,
        )
        .catch((error: unknown) =>
          this.logger.error(
            `Web Push уведомления #${row.id} сорвался`,
            error instanceof Error ? error.stack : String(error),
          ),
        );
    }
    if (
      !presence.isOnline(input.userId) &&
      DIGEST_KINDS.has(row.kind) &&
      telegramSelected
    ) {
      await this.scheduleDigest(row.id);
    }
  }

  /**
   * Непрочитанное, которому пора в Telegram, — у тех, кого по-прежнему нет в
   * сети. Строки помечаются отправленными тем же UPDATE, что их выбирает:
   * дайджест уходит не больше одного раза, даже если сбой случится после.
   * У тех, кто за это время появился, дайджест отменяется — они увидят
   * колокольчик.
   */
  async takeDueDigests(onlineUserIds: number[]): Promise<DigestRow[]> {
    if (onlineUserIds.length > 0) {
      await this.notifications
        .createQueryBuilder()
        .update(Notification)
        .set({ tgDigestDueAt: null, updatedAt: () => '"updatedAt"' })
        .where('"tgDigestDueAt" <= now()')
        .andWhere('"tgDigestSentAt" IS NULL')
        .andWhere('"userId" IN (:...onlineUserIds)', { onlineUserIds })
        .execute();
    }
    const qb = this.notifications
      .createQueryBuilder()
      .update(Notification)
      .set({ tgDigestSentAt: () => 'now()', updatedAt: () => '"updatedAt"' })
      .where('"tgDigestDueAt" <= now()')
      .andWhere('"tgDigestSentAt" IS NULL')
      .andWhere('"readAt" IS NULL');
    if (onlineUserIds.length > 0) {
      qb.andWhere('"userId" NOT IN (:...onlineUserIds)', { onlineUserIds });
    }
    const result = await qb
      .returning(['id', 'userId', 'kind', 'title', 'body', 'link', 'count'])
      .execute();
    return result.raw as DigestRow[];
  }

  async list(userId: number, beforeId?: number): Promise<NotificationPage> {
    const rows = await this.notifications.find({
      where: {
        userId,
        kind: Not(EXTERNAL_MESSAGE_KIND),
        ...(beforeId === undefined ? {} : { id: LessThan(beforeId) }),
      },
      order: { id: 'DESC' },
      take: PAGE_SIZE + 1,
    });
    return {
      items: rows.slice(0, PAGE_SIZE).map(toNotificationView),
      hasMore: rows.length > PAGE_SIZE,
      unreadCount: await this.unreadCount(userId),
    };
  }

  unreadCount(userId: number): Promise<number> {
    return this.notifications.count({
      where: { userId, readAt: IsNull(), kind: Not(EXTERNAL_MESSAGE_KIND) },
    });
  }

  async storeExternalMessage(
    userId: number,
    message: { title: string; body: string; link: string },
  ): Promise<string> {
    const row = await this.notifications.save(
      this.notifications.create({
        userId,
        kind: EXTERNAL_MESSAGE_KIND,
        groupKey: null,
        title: message.title.slice(0, 200),
        body: message.body,
        link: message.link,
      }),
    );
    return `/messages/${row.id}`;
  }

  async externalMessage(
    userId: number,
    id: number,
  ): Promise<{ id: number; title: string; body: string; link: string }> {
    const row = await this.notifications.findOne({
      where: { id, userId, kind: EXTERNAL_MESSAGE_KIND },
    });
    if (!row) throw new NotFoundException('Сообщение не найдено');
    return { id: row.id, title: row.title, body: row.body, link: row.link };
  }

  async markRead(userId: number, id: number): Promise<number> {
    const row = await this.notifications.findOne({
      where: { id, userId, kind: Not(EXTERNAL_MESSAGE_KIND) },
    });
    if (!row) {
      throw new NotFoundException('Уведомление не найдено');
    }
    if (row.readAt === null) {
      await this.setRead({ userId, ids: [id] });
      await this.announceRead(userId, [id]);
    }
    return this.unreadCount(userId);
  }

  async markAllRead(userId: number): Promise<number> {
    const unread = await this.notifications.find({
      select: { id: true },
      where: { userId, readAt: IsNull(), kind: Not(EXTERNAL_MESSAGE_KIND) },
    });
    if (unread.length > 0) {
      await this.setRead({ userId, ids: unread.map((row) => row.id) });
      await this.announceRead(
        userId,
        unread.map((row) => row.id),
      );
    }
    // Пересчёт, а не ноль: пока шло обновление, могло прийти новое.
    return this.unreadCount(userId);
  }

  /** Человек дочитал тред — его строка в колокольчике тоже прочитана. */
  async markGroupRead(userId: number, groupKey: string): Promise<void> {
    const unread = await this.notifications.find({
      select: { id: true },
      where: { userId, groupKey, readAt: IsNull() },
    });
    if (unread.length === 0) return;
    await this.setRead({ userId, ids: unread.map((row) => row.id) });
    await this.announceRead(
      userId,
      unread.map((row) => row.id),
    );
  }

  /**
   * Склейка по `groupKey` держится уникальным частичным индексом по
   * непрочитанным строкам, поэтому одновременные сообщения треда не заведут
   * две строки: второй INSERT превращается в UPDATE той же строки.
   */
  private async upsert(input: NotificationInput): Promise<Notification> {
    if (input.groupKey === null) {
      return this.notifications.save(
        this.notifications.create({
          userId: input.userId,
          kind: input.kind,
          groupKey: null,
          title: input.title,
          body: input.body,
          link: input.link,
        }),
      );
    }
    const rows = await this.notifications.query<Notification[]>(
      `INSERT INTO "notification" ("userId", "kind", "groupKey", "title", "body", "link")
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT ("userId", "groupKey")
         WHERE "readAt" IS NULL AND "groupKey" IS NOT NULL
       DO UPDATE SET "count" = "notification"."count" + 1,
                     "title" = EXCLUDED."title",
                     "body" = EXCLUDED."body",
                     "link" = EXCLUDED."link",
                     "updatedAt" = now()
       RETURNING "id"`,
      [
        input.userId,
        input.kind,
        input.groupKey,
        input.title,
        input.body,
        input.link,
      ],
    );
    return this.notifications.findOneOrFail({ where: { id: rows[0].id } });
  }

  /**
   * `updatedAt` строки — время последнего события в ней, его показывает
   * колокольчик. Прочтение событием не является, поэтому колонка сохраняется
   * явно: `@UpdateDateColumn` иначе переписал бы её временем прочтения.
   */
  private async setRead(target: {
    userId: number;
    ids: number[];
  }): Promise<void> {
    await this.notifications
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: () => 'now()', updatedAt: () => '"updatedAt"' })
      .where(
        '"userId" = :userId AND id IN (:...ids) AND "readAt" IS NULL',
        target,
      )
      .execute();
  }

  /**
   * Один дайджест на непрочитанную строку: следующие сообщения того же треда
   * лягут в неё же и уйдут тем же дайджестом, а не будильником каждые пять
   * минут.
   */
  private async scheduleDigest(id: number): Promise<void> {
    await this.notifications
      .createQueryBuilder()
      .update(Notification)
      .set({
        tgDigestDueAt: new Date(Date.now() + this.config.telegramDigestDelayMs),
        updatedAt: () => '"updatedAt"',
      })
      .where('id = :id', { id })
      .andWhere('"tgDigestDueAt" IS NULL')
      .andWhere('"readAt" IS NULL')
      .execute();
  }

  private async announceRead(userId: number, ids: number[]): Promise<void> {
    this.realtime.toUser(userId, ServerEvent.NotificationRead, {
      ids,
      unreadCount: await this.unreadCount(userId),
    });
  }
}
