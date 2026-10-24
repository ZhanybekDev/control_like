import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { LOCK_CABINET_TREE_SHARED_SQL } from '../cabinets/cabinet-access-audit';
import { compareCabinetNumbers } from '../cabinets/cabinets.service';
import { isUniqueViolation } from '../common/db.constants';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import {
  ChatAccessService,
  isMember,
  type SeatedPerson,
} from './chat-access.service';
import {
  ACCOUNT_OF_USER,
  ChatDirectoryService,
  displayNameOf,
} from './chat-directory.service';
import { ChatNotifyService } from './chat-notify.service';
import {
  ChatViewsService,
  toCabinetRef,
  toPersonRef,
} from './chat-views.service';
import {
  DEFAULT_HISTORY_PAGE,
  MAX_FORWARD_TARGETS,
  type EditMessageDto,
  type ForwardMessagesDto,
  type HistoryQuery,
  type MediaQuery,
  type RoomTasksQuery,
  type SendMessageDto,
} from './dto/chat.inputs';
import type {
  ChatMe,
  HistoryPage,
  MessageEvent,
  RoomRef,
  MediaPage,
  MemberView,
  MessageView,
  ReaderView,
  RoomDetail,
  RoomMembers,
  RoomSummary,
  RoomTasksPage,
} from './dto/chat.views';
import {
  ChatAttachment,
  type AttachmentKind,
} from './entities/chat-attachment.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import {
  ChatMessage,
  type MessageKind,
  type SystemPayload,
} from './entities/chat-message.entity';
import { ChatReadCursor, ChatReadMark } from './entities/chat-read.entity';
import { ChatRoom } from './entities/chat-room.entity';

const SEARCH_LIMIT = 50;
const MEDIA_PAGE_MESSAGES = 40;
const TASKS_PAGE = 30;

const EDITABLE_KINDS: readonly MessageKind[] = ['text', 'media', 'file'];

const MEDIA_KINDS: Record<MediaQuery['section'], AttachmentKind[]> = {
  media: ['image', 'video'],
  files: ['file'],
};

/** Что пишется в тред — общая часть отправки, пересылки, задачи и системной строки. */
export interface NewMessage {
  authorId: number | null;
  authorCabinetId: number | null;
  clientId: string;
  kind: MessageKind;
  body: string;
  payload?: SystemPayload | null;
  replyToId?: number | null;
  forwardedFromId?: number | null;
  forwardOriginAuthorId?: number | null;
  forwardOriginCabinetId?: number | null;
  taskId?: number | null;
}

export function roomRef(room: ChatRoom): RoomRef {
  return {
    id: room.id,
    cabinetLowId: room.cabinetLowId,
    cabinetHighId: room.cabinetHighId,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Вид сообщения по вложениям: фото и видео едут альбомом, файлы — пачкой.
 * Смешанный набор — ошибка клиента: он обязан разложить его на отдельные
 * сообщения.
 */
export function messageKindFor(
  attachments: { kind: AttachmentKind }[],
): MessageKind {
  if (attachments.length === 0) return 'text';
  const kinds = new Set(attachments.map((attachment) => attachment.kind));
  if ([...kinds].every((kind) => kind === 'image' || kind === 'video')) {
    return 'media';
  }
  if ([...kinds].every((kind) => kind === 'file')) return 'file';
  throw new BadRequestException(
    'Фото и файлы отправляются разными сообщениями',
  );
}

@Injectable()
export class ChatService {
  constructor(
    private readonly access: ChatAccessService,
    private readonly directory: ChatDirectoryService,
    private readonly views: ChatViewsService,
    private readonly notify: ChatNotifyService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
    @InjectRepository(ChatMessageAttachment)
    private readonly links: Repository<ChatMessageAttachment>,
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
  ) {}

  async me(userId: number): Promise<ChatMe> {
    const person = await this.directory.person(userId);
    if (!person) throw new ForbiddenException('Логин отключён');
    const cabinet =
      person.cabinetId === null
        ? null
        : await this.cabinets.findOne({ where: { id: person.cabinetId } });
    return {
      userId,
      cabinet: cabinet ? toCabinetRef(cabinet) : null,
      observationEnabled: this.access.observation.enabled,
    };
  }

  /**
   * Все кабинеты, кроме своего, — с тредом или без: написать можно любому, и
   * тред появится с первым обращением. Сначала те, где была переписка, по
   * свежести, потом остальные по номеру.
   */
  async rooms(userId: number): Promise<RoomSummary[]> {
    const actor = await this.access.seated(userId);
    const rows = await this.db.query<
      {
        cabinetId: number;
        number: string;
        name: string;
        roomId: number | null;
        unread: number;
        peerReadSeq: string;
        lastMessageAt: Date | null;
      }[]
    >(
      `SELECT c.id AS "cabinetId", c.number, c.name, r.id AS "roomId",
              r."lastMessageAt",
              (SELECT COUNT(*)::int FROM "chat_message" m
                WHERE m."roomId" = r.id
                  AND m.seq > COALESCE(cur."lastReadSeq", 0)
                  AND m."authorId" IS DISTINCT FROM $1
                  AND m."deletedAt" IS NULL) AS unread,
              COALESCE((SELECT MAX(pc."lastReadSeq") FROM "chat_read_cursor" pc
                          JOIN "user" u ON u.id = pc."userId"
                          JOIN "account" a ON ${ACCOUNT_OF_USER}
                         WHERE pc."roomId" = r.id AND a."cabinetId" = c.id), 0)
                AS "peerReadSeq"
         FROM "cabinet" c
         LEFT JOIN "chat_room" r
           ON r."cabinetLowId" = LEAST(c.id, $2) AND r."cabinetHighId" = GREATEST(c.id, $2)
         LEFT JOIN "chat_read_cursor" cur ON cur."roomId" = r.id AND cur."userId" = $1
        WHERE c.id <> $2`,
      [actor.userId, actor.cabinetId],
    );

    const roomIds = rows
      .map((row) => row.roomId)
      .filter((id): id is number => id !== null);
    const last = roomIds.length
      ? await this.messages
          .createQueryBuilder('m')
          .distinctOn(['m.roomId'])
          .where('m.roomId IN (:...roomIds)', { roomIds })
          .orderBy('m.roomId')
          .addOrderBy('m.seq', 'DESC')
          .getMany()
      : [];
    const lastViews = await this.views.many(last);
    const lastByRoom = new Map(lastViews.map((view) => [view.roomId, view]));

    return rows
      .sort((a, b) => {
        if (a.lastMessageAt && b.lastMessageAt) {
          return (
            new Date(b.lastMessageAt).getTime() -
            new Date(a.lastMessageAt).getTime()
          );
        }
        if (a.lastMessageAt) return -1;
        if (b.lastMessageAt) return 1;
        return compareCabinetNumbers(a.number, b.number);
      })
      .map((row) => ({
        peer: { id: row.cabinetId, number: row.number, name: row.name },
        roomId: row.roomId,
        lastMessage:
          row.roomId === null ? null : (lastByRoom.get(row.roomId) ?? null),
        unread: row.unread,
        peerReadSeq: Number(row.peerReadSeq),
      }));
  }

  async room(userId: number, peerCabinetId: number): Promise<RoomDetail> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    const [cabinets, myCursor, peerReadSeq] = await Promise.all([
      this.cabinets.find({
        where: { id: In([actor.cabinetId, peerCabinetId]) },
      }),
      this.db.getRepository(ChatReadCursor).findOne({
        where: { roomId: room.id, userId: actor.userId },
      }),
      this.peerReadSeq(room.id, peerCabinetId),
    ]);
    const byId = new Map(cabinets.map((cabinet) => [cabinet.id, cabinet]));
    return {
      roomId: room.id,
      me: toCabinetRef(byId.get(actor.cabinetId) as Cabinet),
      peer: toCabinetRef(byId.get(peerCabinetId) as Cabinet),
      observers: await this.access.observation.observers(room.id),
      myReadSeq: myCursor?.lastReadSeq ?? 0,
      peerReadSeq,
    };
  }

  /**
   * Страница истории по возрастанию `seq`.
   *
   * `beforeSeq` листает назад (прокрутка вверх). `afterSeq` — догон после
   * обрыва связи: всё, что пришло позже известного клиенту. Без курсора —
   * последние сообщения треда.
   */
  async history(
    userId: number,
    peerCabinetId: number,
    query: HistoryQuery,
  ): Promise<HistoryPage> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    return this.historyForRoom(room, query);
  }

  async historyForRoom(
    room: ChatRoom,
    query: HistoryQuery,
  ): Promise<HistoryPage> {
    const limit = query.limit ?? DEFAULT_HISTORY_PAGE;

    const qb = this.messages
      .createQueryBuilder('m')
      .where('m.roomId = :roomId', { roomId: room.id })
      .take(limit + 1);

    if (query.afterSeq !== undefined) {
      const rows = await qb
        .andWhere('m.seq > :afterSeq', { afterSeq: query.afterSeq })
        .orderBy('m.seq', 'ASC')
        .getMany();
      return {
        messages: await this.views.many(rows.slice(0, limit)),
        hasMore: rows.length > limit,
      };
    }

    if (query.beforeSeq !== undefined) {
      qb.andWhere('m.seq < :beforeSeq', { beforeSeq: query.beforeSeq });
    }
    const rows = await qb.orderBy('m.seq', 'DESC').getMany();
    return {
      messages: await this.views.many(rows.slice(0, limit).reverse()),
      hasMore: rows.length > limit,
    };
  }

  async send(
    userId: number,
    peerCabinetId: number,
    dto: SendMessageDto,
  ): Promise<MessageView> {
    return this.sendToTarget(userId, { peerCabinetId }, dto);
  }

  async sendObserved(
    userId: number,
    roomId: number,
    dto: SendMessageDto,
  ): Promise<MessageView> {
    return this.sendToTarget(userId, { roomId }, dto);
  }

  private async sendToTarget(
    userId: number,
    target: { peerCabinetId: number } | { roomId: number },
    dto: SendMessageDto,
  ): Promise<MessageView> {
    const resolve = async (manager?: EntityManager) => {
      const actor = await this.access.seated(userId, manager);
      const room =
        'roomId' in target
          ? await this.access.observedRoom(userId, target.roomId, manager)
          : await this.access.roomWith(actor, target.peerCabinetId, manager);
      return { actor, room };
    };
    let result: {
      actor: SeatedPerson;
      room: ChatRoom;
      message: ChatMessage;
      created: boolean;
    };
    try {
      result = await this.db.transaction(async (manager) => {
        if ('roomId' in target)
          await manager.query(LOCK_CABINET_TREE_SHARED_SQL);
        // При унаследованной записи свежие кабинет/дерево читаются после замка,
        // а смена связи/пересадка ждёт окончания этой же транзакции записи.
        const { actor, room } = await resolve(manager);
        const existing = await manager.getRepository(ChatMessage).findOne({
          where: {
            roomId: room.id,
            authorId: actor.userId,
            clientId: dto.clientId,
          },
        });
        if (existing) return { actor, room, message: existing, created: false };
        const body = (dto.body ?? '').trim();
        const attachmentIds = dto.attachmentIds ?? [];
        const attachments = await this.ownUnsentAttachments(
          actor,
          attachmentIds,
          manager,
        );
        const kind = messageKindFor(attachments);
        if (kind === 'text' && body === '')
          throw new BadRequestException('Пустое сообщение не отправить');
        if (dto.replyToId !== undefined)
          await this.assertInRoom(dto.replyToId, room.id, manager);
        const message = await this.insertMessage(manager, room, {
          authorId: actor.userId,
          authorCabinetId: actor.cabinetId,
          clientId: dto.clientId,
          kind,
          body,
          replyToId: dto.replyToId ?? null,
        });
        await this.bindAttachments(
          manager,
          message.id,
          actor.userId,
          attachmentIds,
        );
        if (isMember(room, actor.cabinetId))
          await this.advanceCursor(manager, room.id, actor.userId, message.seq);
        return { actor, room, message, created: true };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const { actor, room } = await resolve();
      const winner = await this.messages.findOneOrFail({
        where: {
          roomId: room.id,
          authorId: actor.userId,
          clientId: dto.clientId,
        },
      });
      return this.views.one(winner);
    }
    if (!result.created) return this.views.one(result.message);
    const view = await this.published(result.room, result.message);
    if (isMember(result.room, result.actor.cabinetId))
      this.announceRead(result.room, result.actor, result.message.seq);
    return view;
  }

  async edit(
    userId: number,
    messageId: number,
    dto: EditMessageDto,
    observedRoomId?: number,
  ): Promise<MessageView> {
    const result = await this.db.transaction(async (manager) => {
      if (observedRoomId !== undefined)
        await manager.query(LOCK_CABINET_TREE_SHARED_SQL);
      const actor = await this.access.seated(userId, manager);
      const { room, message } = await this.access.message(
        actor,
        messageId,
        observedRoomId,
        manager,
      );
      this.assertOwnLive(actor, message, 'Править можно только свои сообщения');
      if (
        !EDITABLE_KINDS.includes(message.kind) ||
        message.forwardedFromId !== null
      ) {
        throw new BadRequestException('Это сообщение не редактируется');
      }
      const body = dto.body.trim();
      if (message.kind === 'text' && body === '')
        throw new BadRequestException(
          'Пустым сообщение не сохранить — удалите его, если оно больше не нужно',
        );
      if (body === message.body) return { room, message, changed: false };
      message.body = body;
      message.editedAt = new Date();
      await manager.save(message);
      return { room, message, changed: true };
    });
    return result.changed
      ? this.updated(result.room, result.message)
      : this.views.one(result.message);
  }

  /** Удаляется своё сообщение, общие файлы остаются у других ссылок. */
  async remove(
    userId: number,
    messageId: number,
    observedRoomId?: number,
  ): Promise<void> {
    const { room, message } = await this.db.transaction(async (manager) => {
      if (observedRoomId !== undefined)
        await manager.query(LOCK_CABINET_TREE_SHARED_SQL);
      const actor = await this.access.seated(userId, manager);
      const { room, message } = await this.access.message(
        actor,
        messageId,
        observedRoomId,
        manager,
      );
      this.assertOwnLive(actor, message, 'Удалить можно только свои сообщения');
      message.deletedAt = new Date();
      message.body = '';
      await manager.save(message);
      await manager.delete(ChatMessageAttachment, { messageId: message.id });
      return { room, message };
    });
    await this.updated(room, message);
  }

  /**
   * Пересылка в треды своего кабинета с другими. Подпись «переслано от»
   * указывает на первоисточник, а не на промежуточного пересыльщика: цепочка
   * пересылок не должна стирать, кто это сказал.
   *
   * Вложения не копируются: новое сообщение ссылается на те же загрузки, и
   * файл в хранилище остаётся одним.
   */
  /**
   * Пересылка одного или нескольких сообщений треда в треды других кабинетов.
   * Копии встают в порядке оригиналов, и в каждый тред — одной транзакцией:
   * пачка не рвётся посередине, если источник удалят во время пересылки.
   * Комментарий — обычное сообщение сразу под пересланными, в той же
   * транзакции: между ними ничего не вклинится.
   */
  async forward(
    userId: number,
    dto: ForwardMessagesDto,
    sourceRoomId?: number,
  ): Promise<{ forwarded: number }> {
    const result = await this.db.transaction(async (manager) => {
      if (sourceRoomId !== undefined || dto.observedRoomIds?.length)
        await manager.query(LOCK_CABINET_TREE_SHARED_SQL);
      const actor = await this.access.seated(userId, manager);
      const ids = [...new Set(dto.messageIds)].sort((a, b) => a - b);
      const found = await Promise.all(
        ids.map((id) => this.access.message(actor, id, sourceRoomId, manager)),
      );
      if (new Set(found.map(({ room }) => room.id)).size > 1) {
        throw new BadRequestException(
          'Переслать разом можно сообщения одного чата',
        );
      }
      const sources = found
        .map(({ message }) => message)
        .sort((a, b) => a.seq - b.seq);
      if (sources.some((m) => m.deletedAt !== null || m.kind === 'system')) {
        throw new BadRequestException('Это сообщение не переслать');
      }
      const allLinks = await manager.getRepository(ChatMessageAttachment).find({
        where: { messageId: In(ids) },
        relations: { attachment: true },
        order: { position: 'ASC' },
      });
      // Вложение сверяется по связи с конкретным сообщением, а не по одному id:
      // пересылка без копий кладёт ту же загрузку в несколько сообщений.
      const parts = new Map<number, Set<string>>();
      for (const part of dto.parts ?? []) {
        if (!ids.includes(part.messageId) || parts.has(part.messageId)) {
          throw new BadRequestException(
            'Часть вложений — из пересылаемого сообщения, одна на сообщение',
          );
        }
        const own = allLinks.filter(
          (link) => link.messageId === part.messageId,
        );
        if (
          part.attachmentIds.some(
            (id) => !own.some((link) => link.attachmentId === id),
          )
        ) {
          throw new BadRequestException('Такого вложения в сообщении нет');
        }
        parts.set(part.messageId, new Set(part.attachmentIds));
      }
      const linksOf = (messageId: number) => {
        const own = allLinks.filter((link) => link.messageId === messageId);
        const picked = parts.get(messageId);
        return picked
          ? own.filter((link) => picked.has(link.attachmentId))
          : own;
      };
      const sourceLinks = sources.flatMap((message) => linksOf(message.id));
      if (sourceLinks.some((link) => link.attachment?.status !== 'ready')) {
        throw new ConflictException(
          'Файл ещё обрабатывается — перешлите, когда он будет готов',
        );
      }

      const comment = (dto.comment ?? '').trim();
      const targets = [...new Set(dto.peerCabinetIds)];
      const inheritedTargets = [...new Set(dto.observedRoomIds ?? [])];
      if (
        targets.length + inheritedTargets.length === 0 ||
        targets.length + inheritedTargets.length > MAX_FORWARD_TARGETS
      ) {
        throw new BadRequestException('Выберите от 1 до 50 переписок');
      }
      const inheritedRooms = await Promise.all(
        inheritedTargets.map((id) =>
          this.access.observedRoom(userId, id, manager),
        ),
      );
      const directRooms = await Promise.all(
        targets.map((peer) => this.access.roomWith(actor, peer, manager)),
      );
      const rooms = [
        ...new Map(
          [...directRooms, ...inheritedRooms].map((room) => [room.id, room]),
        ).values(),
      ].sort((a, b) => a.id - b.id);
      const deliveries: { room: ChatRoom; copies: ChatMessage[] }[] = [];
      for (const room of rooms) {
        const copies = await (async () => {
          // Источники держатся до конца транзакции: удали их автор сейчас, их
          // загрузки остались бы без ссылок раньше, чем на них сошлются копии.
          const locked = await manager.find(ChatMessage, {
            where: { id: In(ids) },
            lock: { mode: 'pessimistic_read' },
          });
          if (
            locked.length !== ids.length ||
            locked.some((source) => source.deletedAt !== null)
          ) {
            throw new ConflictException('Сообщение удалено — переслать нечего');
          }
          const written: ChatMessage[] = [];
          for (const message of sources) {
            const links = linksOf(message.id);
            // Часть альбома — новое сообщение из этих вложений: без подписи
            // альбома и без карточки задачи, вид — по самим вложениям.
            const partial = parts.has(message.id);
            const copy = await this.insertMessage(manager, room, {
              authorId: actor.userId,
              authorCabinetId: actor.cabinetId,
              clientId: randomUUID(),
              kind: partial
                ? messageKindFor(
                    links.flatMap((link) =>
                      link.attachment ? [link.attachment] : [],
                    ),
                  )
                : message.kind,
              body: partial ? '' : message.body,
              taskId: partial ? null : message.taskId,
              forwardedFromId: message.id,
              forwardOriginAuthorId:
                message.forwardOriginAuthorId ?? message.authorId,
              forwardOriginCabinetId:
                message.forwardOriginCabinetId ?? message.authorCabinetId,
            });
            if (links.length > 0) {
              await manager.insert(
                ChatMessageAttachment,
                links.map((link, index) => ({
                  messageId: copy.id,
                  attachmentId: link.attachmentId,
                  position: partial ? index : link.position,
                })),
              );
            }
            written.push(copy);
          }
          if (comment) {
            written.push(
              await this.insertMessage(manager, room, {
                authorId: actor.userId,
                authorCabinetId: actor.cabinetId,
                clientId: randomUUID(),
                kind: 'text',
                body: comment,
              }),
            );
          }
          const last = written[written.length - 1];
          if (isMember(room, actor.cabinetId))
            await this.advanceCursor(manager, room.id, actor.userId, last.seq);
          return written;
        })();
        deliveries.push({ room, copies });
      }
      return { actor, deliveries };
    });
    for (const { room, copies } of result.deliveries) {
      for (const copy of copies) await this.published(room, copy);
      if (isMember(room, result.actor.cabinetId))
        this.announceRead(room, result.actor, copies[copies.length - 1].seq);
    }
    return { forwarded: result.deliveries.length };
  }

  async markRead(
    userId: number,
    peerCabinetId: number,
    seq: number,
  ): Promise<{ lastReadSeq: number }> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    const newest = room.nextSeq - 1;
    const target = Math.min(seq, newest);

    const advanced = await this.db.transaction((manager) =>
      this.advanceCursor(manager, room.id, actor.userId, target),
    );
    if (advanced !== null) {
      this.announceRead(room, actor, advanced);
    }
    if (target >= newest) {
      await this.notifications.markGroupRead(actor.userId, `chat:${room.id}`);
    }
    return {
      lastReadSeq: advanced ?? (await this.cursorOf(room.id, actor.userId)),
    };
  }

  /** Кто и когда прочитал сообщение — все, кроме автора, из обоих кабинетов. */
  async readers(userId: number, messageId: number): Promise<ReaderView[]> {
    const actor = await this.access.seated(userId);
    const { room, message } = await this.access.message(actor, messageId);
    return this.readersForMessage(room, message);
  }

  async readersForMessage(
    room: ChatRoom,
    message: ChatMessage,
  ): Promise<ReaderView[]> {
    const rows = await this.db.query<{ userId: number; readAt: Date }[]>(
      `SELECT DISTINCT ON (m."userId") m."userId", m."readAt"
         FROM "chat_read_mark" m
        WHERE m."roomId" = $1 AND m."fromSeq" < $2 AND m."toSeq" >= $2
          AND m."userId" IS DISTINCT FROM $3
        ORDER BY m."userId", m."readAt"`,
      [room.id, message.seq, message.authorId],
    );
    const people = await this.directory.people(rows.map((row) => row.userId));
    return rows
      .flatMap((row) => {
        const person = people.get(row.userId);
        if (!person) return [];
        return [
          {
            ...toPersonRef(person),
            cabinetId: person.cabinetId,
            readAt: new Date(row.readAt).toISOString(),
          },
        ];
      })
      .sort((a, b) => a.readAt.localeCompare(b.readAt));
  }

  async search(
    userId: number,
    peerCabinetId: number,
    text: string,
  ): Promise<MessageView[]> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    return this.searchForRoom(room, text);
  }

  async searchForRoom(room: ChatRoom, text: string): Promise<MessageView[]> {
    const rows = await this.messages
      .createQueryBuilder('m')
      .where('m.roomId = :roomId', { roomId: room.id })
      .andWhere('m.deletedAt IS NULL')
      .andWhere(`m.body ILIKE :pattern ESCAPE '\\'`, {
        pattern: `%${escapeLike(text)}%`,
      })
      .orderBy('m.seq', 'DESC')
      .take(SEARCH_LIMIT)
      .getMany();
    return this.views.many(rows);
  }

  /**
   * Вкладка «Медиа»: вложения треда, свежие сверху. Листается по сообщениям,
   * а не по файлам — иначе альбом разрезался бы границей страницы и хвост его
   * потерялся бы при переходе к следующей.
   */
  async media(
    userId: number,
    peerCabinetId: number,
    query: MediaQuery,
  ): Promise<MediaPage> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    return this.mediaForRoom(room, query);
  }

  async mediaForRoom(room: ChatRoom, query: MediaQuery): Promise<MediaPage> {
    const kinds = MEDIA_KINDS[query.section];

    const qb = this.messages
      .createQueryBuilder('m')
      .where('m.roomId = :roomId', { roomId: room.id })
      .andWhere('m.deletedAt IS NULL')
      .andWhere(
        `EXISTS (SELECT 1 FROM "chat_message_attachment" l
                   JOIN "chat_attachment" a ON a.id = l."attachmentId"
                  WHERE l."messageId" = m.id AND a.kind IN (:...kinds))`,
        { kinds },
      )
      .orderBy('m.seq', 'DESC')
      .take(MEDIA_PAGE_MESSAGES + 1);
    if (query.beforeSeq !== undefined) {
      qb.andWhere('m.seq < :beforeSeq', { beforeSeq: query.beforeSeq });
    }
    const rows = await qb.getMany();
    const page = rows.slice(0, MEDIA_PAGE_MESSAGES);
    const views = await this.views.many(page);

    return {
      items: views.flatMap((view) =>
        view.attachments
          .filter((attachment) => kinds.includes(attachment.kind))
          .map((attachment) => ({
            attachment,
            messageId: view.id,
            seq: view.seq,
            author: view.author,
            authorCabinetId: view.authorCabinetId,
            createdAt: view.createdAt,
          })),
      ),
      hasMore: rows.length > MEDIA_PAGE_MESSAGES,
    };
  }

  /**
   * Вкладка «Задачи»: каждая задача треда один раз — по последней карточке,
   * свежие сверху. Задачу можно отправить в тот же тред повторно, а удалённая
   * оставляет в треде карточку «задача удалена» — во вкладке ей не место.
   */
  async tasks(
    userId: number,
    peerCabinetId: number,
    query: RoomTasksQuery,
  ): Promise<RoomTasksPage> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    return this.tasksForRoom(room, query);
  }

  async tasksForRoom(
    room: ChatRoom,
    query: RoomTasksQuery,
  ): Promise<RoomTasksPage> {
    const kind: MessageKind = 'task';

    const qb = this.messages
      .createQueryBuilder('m')
      .where('m.roomId = :roomId', { roomId: room.id })
      .andWhere('m.kind = :kind', { kind })
      .andWhere('m.deletedAt IS NULL')
      .andWhere(`EXISTS (SELECT 1 FROM "task" t WHERE t.id = m."taskId")`)
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM "chat_message" later
                      WHERE later."roomId" = m."roomId"
                        AND later."taskId" = m."taskId"
                        AND later.kind = :kind
                        AND later."deletedAt" IS NULL
                        AND later.seq > m.seq)`,
      )
      .orderBy('m.seq', 'DESC')
      .take(TASKS_PAGE + 1);
    if (query.beforeSeq !== undefined) {
      qb.andWhere('m.seq < :beforeSeq', { beforeSeq: query.beforeSeq });
    }
    const rows = await qb.getMany();
    const views = await this.views.many(rows.slice(0, TASKS_PAGE));

    return {
      items: views.flatMap((view) =>
        view.task === null
          ? []
          : [
              {
                task: view.task,
                messageId: view.id,
                seq: view.seq,
                author: view.author,
                authorCabinetId: view.authorCabinetId,
                createdAt: view.createdAt,
              },
            ],
      ),
      hasMore: rows.length > TASKS_PAGE,
    };
  }

  async members(userId: number, peerCabinetId: number): Promise<RoomMembers> {
    const actor = await this.access.seated(userId);
    await this.access.roomWith(actor, peerCabinetId);
    return this.membersForPair(actor.cabinetId, peerCabinetId);
  }

  async membersForPair(first: number, second: number): Promise<RoomMembers> {
    const pair = [first, second];
    const [cabinets, members] = await Promise.all([
      this.cabinets.find({ where: { id: In(pair) } }),
      this.directory.members(pair),
    ]);
    const byId = new Map(cabinets.map((cabinet) => [cabinet.id, cabinet]));
    const presence = this.realtime.presence;
    const side = (cabinetId: number) => ({
      cabinet: toCabinetRef(byId.get(cabinetId) as Cabinet),
      members: members
        .filter((member) => member.cabinetId === cabinetId)
        .map(
          (member): MemberView => ({
            accountId: member.accountId,
            userId: member.userId,
            name: displayNameOf(member),
            position: member.position,
            hasAvatar: member.hasAvatar,
            online: member.userId !== null && presence.isOnline(member.userId),
          }),
        ),
    });
    return { me: side(first), peer: side(second) };
  }

  /**
   * Сообщение от имени системы или задачи: пишется в тред, рассылается и
   * уведомляет — ровно как отправленное человеком. Для других модулей чата
   * (задачи), которым нужен тот же конвейер без проверок composer'а.
   */
  async post(
    room: ChatRoom,
    input: NewMessage,
    options: { attachmentIds?: string[]; manager?: EntityManager } = {},
  ): Promise<ChatMessage> {
    const write = async (manager: EntityManager) => {
      const saved = await this.insertMessage(manager, room, input);
      if (options.attachmentIds?.length && input.authorId !== null) {
        await this.bindAttachments(
          manager,
          saved.id,
          input.authorId,
          options.attachmentIds,
        );
      }
      if (input.authorId !== null && input.kind !== 'system') {
        await this.advanceCursor(manager, room.id, input.authorId, saved.seq);
      }
      return saved;
    };
    return options.manager
      ? write(options.manager)
      : this.db.transaction(write);
  }

  /** Разослать уже записанное сообщение: вкладки обоих кабинетов и уведомления. */
  async published(room: ChatRoom, message: ChatMessage): Promise<MessageView> {
    const view = await this.views.one(message);
    const event: MessageEvent = { room: roomRef(room), message: view };
    this.realtime.toCabinets(
      [room.cabinetLowId, room.cabinetHighId],
      ServerEvent.MessageNew,
      event,
    );
    await this.access.observation.changed(room.id);
    void this.notify.messagePosted(room, view);
    return view;
  }

  async updated(room: ChatRoom, message: ChatMessage): Promise<MessageView> {
    const view = await this.views.one(message);
    this.realtime.toCabinets(
      [room.cabinetLowId, room.cabinetHighId],
      ServerEvent.MessageUpdated,
      { room: roomRef(room), message: view } satisfies MessageEvent,
    );
    await this.access.observation.changed(room.id);
    return view;
  }

  announceRead(room: ChatRoom, actor: SeatedPerson, seq: number): void {
    this.realtime.toCabinets(
      [room.cabinetLowId, room.cabinetHighId],
      ServerEvent.ReadUpdated,
      {
        room: roomRef(room),
        userId: actor.userId,
        cabinetId: actor.cabinetId,
        seq,
      },
    );
  }

  /**
   * Номер выдаётся тем же UPDATE, что блокирует строку треда до конца
   * транзакции: вторая отправка ждёт первую и получает следующий номер.
   */
  private async insertMessage(
    manager: EntityManager,
    room: ChatRoom,
    input: NewMessage,
  ): Promise<ChatMessage> {
    const bumped = await manager
      .createQueryBuilder()
      .update(ChatRoom)
      .set({ nextSeq: () => '"nextSeq" + 1', lastMessageAt: () => 'now()' })
      .where('id = :id', { id: room.id })
      .returning(['nextSeq'])
      .execute();
    const rows = bumped.raw as { nextSeq: string }[];
    const seq = Number(rows[0].nextSeq) - 1;
    return manager.save(
      manager.create(ChatMessage, {
        roomId: room.id,
        seq,
        authorId: input.authorId,
        authorCabinetId: input.authorCabinetId,
        clientId: input.clientId,
        kind: input.kind,
        body: input.body,
        payload: input.payload ?? null,
        replyToId: input.replyToId ?? null,
        forwardedFromId: input.forwardedFromId ?? null,
        forwardOriginAuthorId: input.forwardOriginAuthorId ?? null,
        forwardOriginCabinetId: input.forwardOriginCabinetId ?? null,
        taskId: input.taskId ?? null,
      }),
    );
  }

  /** Вложения, загруженные этим человеком и ещё ни разу не отправленные. */
  async ownUnsentAttachments(
    actor: SeatedPerson,
    ids: string[],
    manager?: EntityManager,
  ): Promise<ChatAttachment[]> {
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Одно вложение указано дважды');
    }
    if (ids.length === 0) return [];
    const found = await (
      manager ? manager.getRepository(ChatAttachment) : this.attachments
    ).find({
      where: { id: In(ids), uploaderId: actor.userId, boundAt: IsNull() },
    });
    if (found.length !== ids.length) {
      throw new BadRequestException(
        'Вложение не найдено или уже отправлено — прикрепите файл заново',
      );
    }
    for (const attachment of found) {
      if (attachment.status === 'uploading') {
        throw new ConflictException(
          `«${attachment.originalName}» ещё загружается`,
        );
      }
      if (attachment.status === 'failed') {
        throw new BadRequestException(
          `«${attachment.originalName}» не удалось обработать: ${attachment.failureReason ?? 'неизвестная причина'}`,
        );
      }
    }
    const byId = new Map(
      found.map((attachment) => [attachment.id, attachment]),
    );
    return ids.map((id) => byId.get(id) as ChatAttachment);
  }

  /**
   * Отметка «отправлено» ставится условно (`boundAt IS NULL`): два сообщения,
   * отправленные одновременно с одним вложением, не заберут его оба — второе
   * откатится.
   */
  private async bindAttachments(
    manager: EntityManager,
    messageId: number,
    uploaderId: number,
    ids: string[],
  ): Promise<void> {
    const boundAt = new Date();
    for (const id of ids) {
      const result = await manager.update(
        ChatAttachment,
        { id, uploaderId, boundAt: IsNull() },
        { boundAt },
      );
      if (result.affected !== 1) {
        throw new ConflictException(
          'Вложение уже отправлено другим сообщением',
        );
      }
    }
    if (ids.length === 0) return;
    await manager.insert(
      ChatMessageAttachment,
      ids.map((attachmentId, position) => ({
        messageId,
        attachmentId,
        position,
      })),
    );
  }

  /**
   * Сдвигает курсор прочтения вперёд и пишет диапазон в журнал.
   * Строка курсора блокируется на время транзакции, поэтому две вкладки
   * одного человека не запишут пересекающиеся диапазоны. Возвращает новый
   * курсор или null, если сдвигать было некуда.
   */
  private async advanceCursor(
    manager: EntityManager,
    roomId: number,
    userId: number,
    seq: number,
  ): Promise<number | null> {
    if (seq <= 0) return null;
    await manager
      .createQueryBuilder()
      .insert()
      .into(ChatReadCursor)
      .values({ roomId, userId, lastReadSeq: 0 })
      .orIgnore()
      .execute();
    const cursor = await manager.findOneOrFail(ChatReadCursor, {
      where: { roomId, userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (seq <= cursor.lastReadSeq) return null;
    const readAt = new Date();
    await manager.insert(ChatReadMark, {
      roomId,
      userId,
      fromSeq: cursor.lastReadSeq,
      toSeq: seq,
      readAt,
    });
    await manager.update(
      ChatReadCursor,
      { roomId, userId },
      { lastReadSeq: seq, updatedAt: readAt },
    );
    return seq;
  }

  private async cursorOf(roomId: number, userId: number): Promise<number> {
    const cursor = await this.db
      .getRepository(ChatReadCursor)
      .findOne({ where: { roomId, userId } });
    return cursor?.lastReadSeq ?? 0;
  }

  private async peerReadSeq(
    roomId: number,
    peerCabinetId: number,
  ): Promise<number> {
    const [row] = await this.db.query<{ seq: string | null }[]>(
      `SELECT MAX(pc."lastReadSeq") AS seq FROM "chat_read_cursor" pc
         JOIN "user" u ON u.id = pc."userId"
         JOIN "account" a ON ${ACCOUNT_OF_USER}
        WHERE pc."roomId" = $1 AND a."cabinetId" = $2`,
      [roomId, peerCabinetId],
    );
    return row.seq === null ? 0 : Number(row.seq);
  }

  private async assertInRoom(
    messageId: number,
    roomId: number,
    manager?: EntityManager,
  ): Promise<void> {
    const target = await (
      manager ? manager.getRepository(ChatMessage) : this.messages
    ).findOne({ where: { id: messageId } });
    if (!target || target.roomId !== roomId) {
      throw new BadRequestException(
        'Ответить можно только на сообщение этого треда',
      );
    }
  }

  private assertOwnLive(
    actor: SeatedPerson,
    message: ChatMessage,
    notOwn: string,
  ): void {
    if (message.authorId !== actor.userId) throw new ForbiddenException(notOwn);
    if (message.deletedAt !== null) {
      throw new ConflictException('Сообщение уже удалено');
    }
  }
}
