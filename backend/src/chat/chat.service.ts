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
import { compareCabinetNumbers } from '../cabinets/cabinets.service';
import { isUniqueViolation } from '../common/db.constants';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import { ChatAccessService, type SeatedPerson } from './chat-access.service';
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
  type EditMessageDto,
  type ForwardMessageDto,
  type HistoryQuery,
  type MediaQuery,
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
} from './dto/chat.views';
import {
  ChatAttachment,
  type AttachmentKind,
} from './entities/chat-attachment.entity';
import {
  ChatMessage,
  type MessageKind,
  type SystemPayload,
} from './entities/chat-message.entity';
import { ChatReadCursor, ChatReadMark } from './entities/chat-read.entity';
import { ChatRoom } from './entities/chat-room.entity';

const SEARCH_LIMIT = 50;
const MEDIA_PAGE_MESSAGES = 40;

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
    return { userId, cabinet: cabinet ? toCabinetRef(cabinet) : null };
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
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);

    const existing = await this.messages.findOne({
      where: {
        roomId: room.id,
        authorId: actor.userId,
        clientId: dto.clientId,
      },
    });
    if (existing) return this.views.one(existing);

    const body = (dto.body ?? '').trim();
    const attachmentIds = dto.attachmentIds ?? [];
    const attachments = await this.ownUnsentAttachments(actor, attachmentIds);
    const kind = messageKindFor(attachments);
    if (kind === 'text' && body === '') {
      throw new BadRequestException('Пустое сообщение не отправить');
    }
    if (dto.replyToId !== undefined) {
      await this.assertInRoom(dto.replyToId, room.id);
    }

    let message: ChatMessage;
    try {
      message = await this.db.transaction(async (manager) => {
        const saved = await this.insertMessage(manager, room, {
          authorId: actor.userId,
          authorCabinetId: actor.cabinetId,
          clientId: dto.clientId,
          kind,
          body,
          replyToId: dto.replyToId ?? null,
        });
        await this.bindAttachments(
          manager,
          saved.id,
          actor.userId,
          attachmentIds,
        );
        await this.advanceCursor(manager, room.id, actor.userId, saved.seq);
        return saved;
      });
    } catch (error) {
      // Повтор отправки обогнал первую попытку — вернуть записанное ею.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.messages.findOneOrFail({
        where: {
          roomId: room.id,
          authorId: actor.userId,
          clientId: dto.clientId,
        },
      });
      return this.views.one(winner);
    }

    const view = await this.published(room, message);
    this.announceRead(room, actor, message.seq);
    return view;
  }

  async edit(
    userId: number,
    messageId: number,
    dto: EditMessageDto,
  ): Promise<MessageView> {
    const actor = await this.access.seated(userId);
    const { room, message } = await this.access.message(actor, messageId);
    this.assertOwnLive(actor, message, 'Править можно только свои сообщения');
    if (
      !EDITABLE_KINDS.includes(message.kind) ||
      message.forwardedFromId !== null
    ) {
      throw new BadRequestException('Это сообщение не редактируется');
    }
    const body = dto.body.trim();
    if (message.kind === 'text' && body === '') {
      throw new BadRequestException(
        'Пустым сообщение не сохранить — удалите его, если оно больше не нужно',
      );
    }
    if (body === message.body) return this.views.one(message);

    message.body = body;
    message.editedAt = new Date();
    await this.messages.save(message);
    return this.updated(room, message);
  }

  async remove(userId: number, messageId: number): Promise<void> {
    const actor = await this.access.seated(userId);
    const { room, message } = await this.access.message(actor, messageId);
    this.assertOwnLive(actor, message, 'Удалить можно только свои сообщения');
    message.deletedAt = new Date();
    message.body = '';
    await this.messages.save(message);
    await this.updated(room, message);
  }

  /**
   * Пересылка в треды своего кабинета с другими. Подпись «переслано от»
   * указывает на первоисточник, а не на промежуточного пересыльщика: цепочка
   * пересылок не должна стирать, кто это сказал.
   */
  async forward(
    userId: number,
    messageId: number,
    dto: ForwardMessageDto,
  ): Promise<{ forwarded: number }> {
    const actor = await this.access.seated(userId);
    const { message } = await this.access.message(actor, messageId);
    if (message.deletedAt !== null || message.kind === 'system') {
      throw new BadRequestException('Это сообщение не переслать');
    }
    const sourceAttachments = await this.attachments.find({
      where: { messageId: message.id },
      order: { position: 'ASC' },
    });
    if (sourceAttachments.some((attachment) => attachment.status !== 'ready')) {
      throw new ConflictException(
        'Файл ещё обрабатывается — перешлите, когда он будет готов',
      );
    }

    const targets = [...new Set(dto.peerCabinetIds)];
    const rooms = await Promise.all(
      targets.map((peer) => this.access.roomWith(actor, peer)),
    );
    for (const room of rooms) {
      const copy = await this.db.transaction(async (manager) => {
        const saved = await this.insertMessage(manager, room, {
          authorId: actor.userId,
          authorCabinetId: actor.cabinetId,
          clientId: randomUUID(),
          kind: message.kind,
          body: message.body,
          taskId: message.taskId,
          forwardedFromId: message.id,
          forwardOriginAuthorId:
            message.forwardOriginAuthorId ?? message.authorId,
          forwardOriginCabinetId:
            message.forwardOriginCabinetId ?? message.authorCabinetId,
        });
        await manager.insert(
          ChatAttachment,
          sourceAttachments.map((attachment) => ({
            ...attachment,
            id: randomUUID(),
            messageId: saved.id,
            uploaderId: actor.userId,
            s3UploadId: null,
            createdAt: undefined,
          })),
        );
        await this.advanceCursor(manager, room.id, actor.userId, saved.seq);
        return saved;
      });
      await this.published(room, copy);
      this.announceRead(room, actor, copy.seq);
    }
    return { forwarded: rooms.length };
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
    const kinds = MEDIA_KINDS[query.section];

    const qb = this.messages
      .createQueryBuilder('m')
      .where('m.roomId = :roomId', { roomId: room.id })
      .andWhere('m.deletedAt IS NULL')
      .andWhere(
        `EXISTS (SELECT 1 FROM "chat_attachment" a WHERE a."messageId" = m.id AND a.kind IN (:...kinds))`,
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

  async members(userId: number, peerCabinetId: number): Promise<RoomMembers> {
    const actor = await this.access.seated(userId);
    await this.access.roomWith(actor, peerCabinetId);
    const pair = [actor.cabinetId, peerCabinetId];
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
    return { me: side(actor.cabinetId), peer: side(peerCabinetId) };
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

  /** Вложения, загруженные этим человеком и ещё ни к чему не привязанные. */
  async ownUnsentAttachments(
    actor: SeatedPerson,
    ids: string[],
  ): Promise<ChatAttachment[]> {
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Одно вложение указано дважды');
    }
    if (ids.length === 0) return [];
    const found = await this.attachments.find({
      where: { id: In(ids), uploaderId: actor.userId, messageId: IsNull() },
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
   * Привязка условная (`messageId IS NULL`): два сообщения, отправленные
   * одновременно с одним вложением, не заберут его оба — второе откатится.
   */
  private async bindAttachments(
    manager: EntityManager,
    messageId: number,
    uploaderId: number,
    ids: string[],
  ): Promise<void> {
    for (const [position, id] of ids.entries()) {
      const result = await manager.update(
        ChatAttachment,
        { id, uploaderId, messageId: IsNull() },
        { messageId, position },
      );
      if (result.affected !== 1) {
        throw new ConflictException(
          'Вложение уже отправлено другим сообщением',
        );
      }
    }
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

  private async assertInRoom(messageId: number, roomId: number): Promise<void> {
    const target = await this.messages.findOne({ where: { id: messageId } });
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
