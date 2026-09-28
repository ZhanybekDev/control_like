import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import {
  toNotificationView,
  type NotificationPage,
} from './dto/notification.view';
import { Notification, type NotificationKind } from './notification.entity';

const PAGE_SIZE = 30;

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
 * смотрит в тред — никуда; вкладка на экране — событие в сокет (там его
 * покажут тостом).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    private readonly realtime: RealtimeService,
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
  }

  async list(userId: number, beforeId?: number): Promise<NotificationPage> {
    const rows = await this.notifications.find({
      where: {
        userId,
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
    return this.notifications.count({ where: { userId, readAt: IsNull() } });
  }

  async markRead(userId: number, id: number): Promise<number> {
    const row = await this.notifications.findOne({ where: { id, userId } });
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
      where: { userId, readAt: IsNull() },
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
  private async setRead(target: { userId: number; ids: number[] }): Promise<void> {
    await this.notifications
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: () => 'now()', updatedAt: () => '"updatedAt"' })
      .where('"userId" = :userId AND id IN (:...ids) AND "readAt" IS NULL', target)
      .execute();
  }

  private async announceRead(userId: number, ids: number[]): Promise<void> {
    this.realtime.toUser(userId, ServerEvent.NotificationRead, {
      ids,
      unreadCount: await this.unreadCount(userId),
    });
  }
}
