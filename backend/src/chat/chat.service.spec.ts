import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import { ChatAccessService, type SeatedPerson } from './chat-access.service';
import { ChatDirectoryService } from './chat-directory.service';
import { ChatNotifyService } from './chat-notify.service';
import { ChatViewsService } from './chat-views.service';
import { ChatService, messageKindFor } from './chat.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';

const CLIENT_ID = '0b6f3c8e-3d1c-4c47-9a36-6a8f4f0e2b11';
const ME: SeatedPerson = {
  userId: 5,
  username: 'anna',
  accountId: 1,
  fullName: 'Анна',
  cabinetId: 1,
  language: 'ru',
  hasAvatar: false,
  telegramChatId: null,
};
const ROOM = {
  id: 30,
  cabinetLowId: 1,
  cabinetHighId: 3,
  nextSeq: 8,
} as ChatRoom;

function message(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 70,
    roomId: ROOM.id,
    seq: 4,
    authorId: ME.userId,
    authorCabinetId: ME.cabinetId,
    clientId: CLIENT_ID,
    kind: 'text',
    body: 'Привет',
    payload: null,
    replyToId: null,
    forwardedFromId: null,
    forwardOriginAuthorId: null,
    forwardOriginCabinetId: null,
    taskId: null,
    editedAt: null,
    deletedAt: null,
    createdAt: new Date('2026-09-28T10:00:00Z'),
    ...over,
  };
}

function attachment(over: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: 'a1',
    uploaderId: ME.userId,
    kind: 'image',
    status: 'ready',
    fileId: 'f1',
    sourceSha256: null,
    s3UploadId: null,
    mime: 'image/jpeg',
    size: 1000,
    originalName: 'photo.webp',
    partSize: 1000,
    partCount: 1,
    failureReason: null,
    boundAt: null,
    createdAt: new Date('2026-09-28T10:00:00Z'),
    ...over,
  };
}

describe('messageKindFor', () => {
  it('should_call_a_message_without_attachments_text', () => {
    expect(messageKindFor([])).toBe('text');
  });

  it('should_send_photos_and_videos_as_one_album', () => {
    expect(messageKindFor([{ kind: 'image' }, { kind: 'video' }])).toBe(
      'media',
    );
  });

  it('should_send_files_as_a_bundle', () => {
    expect(messageKindFor([{ kind: 'file' }, { kind: 'file' }])).toBe('file');
  });

  it('should_refuse_mixing_photos_with_files', () => {
    expect(() => messageKindFor([{ kind: 'image' }, { kind: 'file' }])).toThrow(
      BadRequestException,
    );
  });
});

describe('ChatService', () => {
  let service: ChatService;

  const access = {
    observation: {
      enabled: false,
      changed: jest.fn(() => Promise.resolve()),
      observers: jest.fn(() => Promise.resolve([])),
    },
    seated: jest.fn(() => Promise.resolve(ME)),
    roomWith: jest.fn(() => Promise.resolve(ROOM)),
    message: jest.fn(),
  };
  const views = {
    one: jest.fn((row: ChatMessage) => Promise.resolve({ id: row.id })),
    many: jest.fn(),
  };
  const notify = { messagePosted: jest.fn(() => Promise.resolve()) };
  const realtime = { toCabinets: jest.fn() };
  const messages = {
    findOne: jest.fn(),
    save: jest.fn((row: ChatMessage) => Promise.resolve(row)),
    createQueryBuilder: jest.fn(),
  };
  const attachments = {
    find: jest.fn(() => Promise.resolve([] as ChatAttachment[])),
  };
  const links = {
    find: jest.fn(() => Promise.resolve([] as ChatMessageAttachment[])),
  };

  // Транзакция: номер выдаёт UPDATE … RETURNING, запись — save, курсор
  // прочтения — insert/findOneOrFail/update. Сообщения пишутся в `written`.
  const written: Partial<ChatMessage>[] = [];
  const builder = {
    update: () => builder,
    set: () => builder,
    where: () => builder,
    returning: () => builder,
    insert: () => builder,
    into: () => builder,
    values: () => builder,
    orIgnore: () => builder,
    execute: jest.fn(() => Promise.resolve({ raw: [{ nextSeq: '9' }] })),
  };
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === ChatMessage) return messages;
      if (entity === ChatAttachment) return attachments;
      if (entity === ChatMessageAttachment) return links;
      throw new Error('Unexpected repository in chat transaction');
    },
    createQueryBuilder: () => builder,
    create: (_entity: unknown, data: Partial<ChatMessage>) => data,
    save: jest.fn((data: Partial<ChatMessage>) => {
      written.push(data);
      return Promise.resolve({ ...data, id: 100 + written.length });
    }),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneOrFail: jest.fn(() => Promise.resolve({ lastReadSeq: 0 })),
    insert: jest.fn(() => Promise.resolve()),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
    delete: jest.fn(() => Promise.resolve({ affected: 1 })),
  };
  const db = {
    transaction: jest.fn((work: (m: typeof manager) => Promise<unknown>) =>
      work(manager),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    written.length = 0;
    const module = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: ChatAccessService, useValue: access },
        { provide: ChatDirectoryService, useValue: {} },
        { provide: ChatViewsService, useValue: views },
        { provide: ChatNotifyService, useValue: notify },
        { provide: NotificationsService, useValue: {} },
        { provide: RealtimeService, useValue: realtime },
        { provide: getDataSourceToken(), useValue: db },
        { provide: getRepositoryToken(ChatMessage), useValue: messages },
        { provide: getRepositoryToken(ChatAttachment), useValue: attachments },
        {
          provide: getRepositoryToken(ChatMessageAttachment),
          useValue: links,
        },
        { provide: getRepositoryToken(Cabinet), useValue: {} },
      ],
    }).compile();
    service = module.get(ChatService);
  });

  describe('send', () => {
    it('should_return_the_first_message_when_the_send_is_repeated', async () => {
      messages.findOne.mockResolvedValueOnce(message({ id: 55 }));
      await expect(
        service.send(ME.userId, 3, { clientId: CLIENT_ID, body: 'Привет' }),
      ).resolves.toEqual({ id: 55 });
      expect(written).toHaveLength(0);
    });

    it('should_400_an_empty_text', async () => {
      messages.findOne.mockResolvedValueOnce(null);
      await expect(
        service.send(ME.userId, 3, { clientId: CLIENT_ID, body: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_400_a_reply_to_a_message_of_another_thread', async () => {
      messages.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(message({ id: 9, roomId: 999 }));
      await expect(
        service.send(ME.userId, 3, {
          clientId: CLIENT_ID,
          body: 'Да',
          replyToId: 9,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_write_the_trimmed_text_with_the_next_number_and_tell_both_cabinets', async () => {
      messages.findOne.mockResolvedValueOnce(null);
      await service.send(ME.userId, 3, {
        clientId: CLIENT_ID,
        body: '  Акты готовы  ',
      });
      expect(written[0]).toMatchObject({
        roomId: ROOM.id,
        seq: 8,
        kind: 'text',
        body: 'Акты готовы',
        authorCabinetId: ME.cabinetId,
      });
      expect(realtime.toCabinets).toHaveBeenCalledWith(
        [1, 3],
        ServerEvent.MessageNew,
        expect.anything(),
      );
      // Своё сообщение прочитано сразу — курсор автора сдвигается на него.
      expect(manager.update).toHaveBeenCalledWith(
        expect.anything(),
        { roomId: ROOM.id, userId: ME.userId },
        expect.objectContaining({ lastReadSeq: 8 }),
      );
    });

    it('should_mark_the_files_sent_and_link_them_in_album_order', async () => {
      messages.findOne.mockResolvedValueOnce(null);
      attachments.find.mockResolvedValueOnce([
        attachment({ id: 'a2' }),
        attachment({ id: 'a1' }),
      ]);
      await service.send(ME.userId, 3, {
        clientId: CLIENT_ID,
        attachmentIds: ['a1', 'a2'],
      });
      expect(manager.update).toHaveBeenCalledWith(
        ChatAttachment,
        expect.objectContaining({ id: 'a1', uploaderId: ME.userId }),
        expect.objectContaining({ boundAt: expect.any(Date) as Date }),
      );
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 101, attachmentId: 'a1', position: 0 },
        { messageId: 101, attachmentId: 'a2', position: 1 },
      ]);
    });

    it('should_409_when_another_message_took_the_file_first', async () => {
      messages.findOne.mockResolvedValueOnce(null);
      attachments.find.mockResolvedValueOnce([attachment()]);
      manager.update.mockResolvedValueOnce({ affected: 0 });
      await expect(
        service.send(ME.userId, 3, {
          clientId: CLIENT_ID,
          attachmentIds: ['a1'],
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_409_a_file_that_is_still_uploading', async () => {
      messages.findOne.mockResolvedValueOnce(null);
      attachments.find.mockResolvedValueOnce([
        attachment({ status: 'uploading', fileId: null }),
      ]);
      await expect(
        service.send(ME.userId, 3, {
          clientId: CLIENT_ID,
          attachmentIds: ['a1'],
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(written).toHaveLength(0);
    });
  });

  describe('edit', () => {
    it('should_403_editing_someone_elses_message', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ authorId: 99 }),
      });
      await expect(
        service.edit(ME.userId, 70, { body: 'Новое' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should_refuse_editing_a_forwarded_message', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ forwardedFromId: 3 }),
      });
      await expect(
        service.edit(ME.userId, 70, { body: 'Новое' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_refuse_emptying_a_text_message', async () => {
      access.message.mockResolvedValueOnce({ room: ROOM, message: message() });
      await expect(
        service.edit(ME.userId, 70, { body: '  ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_let_a_photo_caption_be_cleared', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ kind: 'media', body: 'Подпись' }),
      });
      await service.edit(ME.userId, 70, { body: '' });
      const [saved] = manager.save.mock.calls[0];
      expect(saved.body).toBe('');
      expect(saved.editedAt).toBeInstanceOf(Date);
    });

    it('should_not_mark_as_edited_when_nothing_changed', async () => {
      access.message.mockResolvedValueOnce({ room: ROOM, message: message() });
      await service.edit(ME.userId, 70, { body: ' Привет ' });
      expect(messages.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should_blank_the_message_drop_its_attachments_and_announce_it', async () => {
      access.message.mockResolvedValueOnce({ room: ROOM, message: message() });
      await service.remove(ME.userId, 70);
      const [saved] = manager.save.mock.calls[0] as unknown as [ChatMessage];
      expect(saved.body).toBe('');
      expect(saved.deletedAt).toBeInstanceOf(Date);
      // Ссылки снимаются, а сами загрузки убирает уборка: их может
      // показывать пересланное сообщение.
      expect(manager.delete).toHaveBeenCalledWith(ChatMessageAttachment, {
        messageId: 70,
      });
      expect(realtime.toCabinets).toHaveBeenCalledWith(
        [1, 3],
        ServerEvent.MessageUpdated,
        expect.anything(),
      );
    });

    it('should_409_a_message_that_is_already_deleted', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ deletedAt: new Date() }),
      });
      await expect(service.remove(ME.userId, 70)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('forward', () => {
    const to = (peerCabinetIds: number[], messageIds = [70]) => ({
      messageIds,
      peerCabinetIds,
    });

    it('should_refuse_forwarding_a_system_line', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ kind: 'system', authorId: null }),
      });
      await expect(service.forward(ME.userId, to([10]))).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should_409_while_a_file_is_still_processing', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ kind: 'media' }),
      });
      links.find.mockResolvedValueOnce([
        {
          messageId: 70,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ status: 'processing', fileId: null }),
        },
      ]);
      await expect(service.forward(ME.userId, to([10]))).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should_credit_the_original_author_through_a_chain_of_forwards', async () => {
      const source = message({
        authorId: 7,
        forwardedFromId: 40,
        forwardOriginAuthorId: 42,
        forwardOriginCabinetId: 12,
      });
      access.message.mockResolvedValueOnce({ room: ROOM, message: source });
      manager.find.mockResolvedValue([source]);
      access.roomWith
        .mockResolvedValueOnce({ ...ROOM, id: 10 })
        .mockResolvedValueOnce({ ...ROOM, id: 12 });
      const result = await service.forward(ME.userId, to([10, 10, 12]));
      // Повтор кабинета в списке — одна пересылка, а не две.
      expect(result).toEqual({ forwarded: 2 });
      expect(written).toHaveLength(2);
      expect(written[0]).toMatchObject({
        authorId: ME.userId,
        forwardedFromId: 70,
        forwardOriginAuthorId: 42,
        forwardOriginCabinetId: 12,
      });
    });

    it('should_keep_the_order_of_the_originals_and_write_the_batch_at_once', async () => {
      const later = message({ id: 72, seq: 9, body: 'второе' });
      const earlier = message({ id: 71, seq: 5, body: 'первое' });
      access.message
        .mockResolvedValueOnce({ room: ROOM, message: later })
        .mockResolvedValueOnce({ room: ROOM, message: earlier });
      manager.find.mockResolvedValue([later, earlier]);
      await service.forward(ME.userId, to([10], [72, 71]));
      expect(written.map((copy) => copy.body)).toEqual(['первое', 'второе']);
      expect(db.transaction).toHaveBeenCalledTimes(1);
      const announced = realtime.toCabinets.mock.calls.filter(
        (call: unknown[]) => call[1] === ServerEvent.MessageNew,
      );
      expect(announced).toHaveLength(2);
    });

    it('should_put_the_comment_right_below_as_a_plain_message', async () => {
      const source = message({ id: 71, seq: 5, body: 'распоряжение' });
      access.message.mockResolvedValueOnce({ room: ROOM, message: source });
      manager.find.mockResolvedValue([source]);
      await service.forward(ME.userId, {
        ...to([10], [71]),
        comment: '  Ознакомьтесь  ',
      });
      expect(written.map((copy) => copy.body)).toEqual([
        'распоряжение',
        'Ознакомьтесь',
      ]);
      expect(written[1]).toMatchObject({
        kind: 'text',
        authorId: ME.userId,
        forwardedFromId: null,
        replyToId: null,
      });
    });

    it('should_forward_one_photo_of_an_album_as_its_own_message', async () => {
      const album = message({ kind: 'media', body: 'Подпись альбома' });
      access.message.mockResolvedValueOnce({ room: ROOM, message: album });
      manager.find.mockResolvedValue([album]);
      links.find.mockResolvedValueOnce([
        {
          messageId: 70,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
        {
          messageId: 70,
          attachmentId: 'a2',
          position: 1,
          attachment: attachment({ id: 'a2' }),
        },
      ]);
      await service.forward(ME.userId, {
        ...to([10]),
        parts: [{ messageId: 70, attachmentIds: ['a2'] }],
      });
      expect(written[0]).toMatchObject({
        kind: 'media',
        body: '',
        taskId: null,
      });
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 101, attachmentId: 'a2', position: 0 },
      ]);
    });

    it('should_refuse_an_attachment_that_is_not_in_the_message', async () => {
      access.message.mockResolvedValueOnce({
        room: ROOM,
        message: message({ kind: 'media' }),
      });
      links.find.mockResolvedValueOnce([
        {
          messageId: 70,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
      ]);
      await expect(
        service.forward(ME.userId, {
          ...to([10]),
          parts: [{ messageId: 70, attachmentIds: ['zz'] }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(written).toHaveLength(0);
    });

    it('should_forward_whole_messages_and_one_photo_of_an_album_in_one_batch', async () => {
      const text = message({ id: 71, seq: 5, body: 'распоряжение' });
      const album = message({ id: 72, seq: 6, kind: 'media', body: 'Подпись' });
      access.message
        .mockResolvedValueOnce({ room: ROOM, message: album })
        .mockResolvedValueOnce({ room: ROOM, message: text });
      manager.find.mockResolvedValue([album, text]);
      links.find.mockResolvedValueOnce([
        {
          messageId: 72,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
        {
          messageId: 72,
          attachmentId: 'a2',
          position: 1,
          attachment: attachment({ id: 'a2' }),
        },
      ]);
      await service.forward(ME.userId, {
        ...to([10], [72, 71]),
        parts: [{ messageId: 72, attachmentIds: ['a2'] }],
      });
      expect(written.map((copy) => [copy.kind, copy.body])).toEqual([
        ['text', 'распоряжение'],
        ['media', ''],
      ]);
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 102, attachmentId: 'a2', position: 0 },
      ]);
    });

    it('should_pick_a_shared_upload_only_from_the_message_it_was_picked_in', async () => {
      // Пересылка без копий: та же загрузка лежит и в оригинале, и в пересланном.
      const original = message({
        id: 71,
        seq: 5,
        kind: 'media',
        body: 'Оригинал',
      });
      const copy = message({ id: 72, seq: 6, kind: 'media', body: '' });
      access.message
        .mockResolvedValueOnce({ room: ROOM, message: original })
        .mockResolvedValueOnce({ room: ROOM, message: copy });
      manager.find.mockResolvedValue([original, copy]);
      links.find.mockResolvedValueOnce([
        {
          messageId: 71,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
        {
          messageId: 71,
          attachmentId: 'a2',
          position: 1,
          attachment: attachment({ id: 'a2' }),
        },
        {
          messageId: 72,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
        {
          messageId: 72,
          attachmentId: 'a2',
          position: 1,
          attachment: attachment({ id: 'a2' }),
        },
      ]);
      await service.forward(ME.userId, {
        ...to([10], [71, 72]),
        parts: [{ messageId: 72, attachmentIds: ['a1'] }],
      });
      expect(written.map((item) => item.body)).toEqual(['Оригинал', '']);
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 101, attachmentId: 'a1', position: 0 },
        { messageId: 101, attachmentId: 'a2', position: 1 },
      ]);
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 102, attachmentId: 'a1', position: 0 },
      ]);
    });

    it('should_refuse_a_part_of_a_message_outside_the_batch_or_given_twice', async () => {
      for (const parts of [
        [{ messageId: 99, attachmentIds: ['a1'] }],
        [
          { messageId: 70, attachmentIds: ['a1'] },
          { messageId: 70, attachmentIds: ['a1'] },
        ],
      ]) {
        access.message.mockResolvedValueOnce({
          room: ROOM,
          message: message({ kind: 'media' }),
        });
        links.find.mockResolvedValueOnce([
          {
            messageId: 70,
            attachmentId: 'a1',
            position: 0,
            attachment: attachment({ id: 'a1' }),
          },
        ]);
        await expect(
          service.forward(ME.userId, { ...to([10]), parts }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(written).toHaveLength(0);
    });

    it('should_refuse_mixing_messages_of_different_chats', async () => {
      access.message
        .mockResolvedValueOnce({ room: ROOM, message: message({ id: 71 }) })
        .mockResolvedValueOnce({
          room: { ...ROOM, id: 31 },
          message: message({ id: 72, roomId: 31 }),
        });
      await expect(
        service.forward(ME.userId, to([10], [71, 72])),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(written).toHaveLength(0);
    });

    it('should_link_the_same_uploads_instead_of_copying_files', async () => {
      const source = message({ kind: 'media', body: '' });
      access.message.mockResolvedValueOnce({ room: ROOM, message: source });
      manager.find.mockResolvedValue([source]);
      links.find.mockResolvedValueOnce([
        {
          messageId: 70,
          attachmentId: 'a1',
          position: 0,
          attachment: attachment({ id: 'a1' }),
        },
        {
          messageId: 70,
          attachmentId: 'a2',
          position: 1,
          attachment: attachment({ id: 'a2', kind: 'video' }),
        },
      ]);
      await service.forward(ME.userId, to([10]));
      expect(manager.insert).toHaveBeenCalledWith(ChatMessageAttachment, [
        { messageId: 101, attachmentId: 'a1', position: 0 },
        { messageId: 101, attachmentId: 'a2', position: 1 },
      ]);
      expect(manager.insert).not.toHaveBeenCalledWith(
        ChatAttachment,
        expect.anything(),
      );
    });

    it('should_409_when_the_source_was_deleted_while_forwarding', async () => {
      access.message.mockResolvedValueOnce({ room: ROOM, message: message() });
      manager.find.mockResolvedValueOnce([message({ deletedAt: new Date() })]);
      await expect(service.forward(ME.userId, to([10]))).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(written).toHaveLength(0);
    });
  });

  describe('tasks', () => {
    interface ListQuery {
      where: () => ListQuery;
      andWhere: jest.Mock<ListQuery, [string, Record<string, unknown>?]>;
      orderBy: () => ListQuery;
      take: () => ListQuery;
      getMany: () => Promise<ChatMessage[]>;
    }

    function listQuery(rows: ChatMessage[]): ListQuery {
      const query: ListQuery = {
        where: () => query,
        andWhere: jest.fn(() => query),
        orderBy: () => query,
        take: () => query,
        getMany: () => Promise.resolve(rows),
      };
      messages.createQueryBuilder.mockReturnValueOnce(query);
      return query;
    }

    const card = { id: 12, title: 'Сверка', status: 'Назначена' };

    it('should_list_live_task_cards_and_skip_a_card_whose_task_is_gone', async () => {
      listQuery([
        message({ id: 81, seq: 9, kind: 'task', taskId: 12 }),
        message({ id: 80, seq: 6, kind: 'task', taskId: 11 }),
      ]);
      views.many.mockResolvedValueOnce([
        {
          id: 81,
          seq: 9,
          task: card,
          author: null,
          authorCabinetId: 1,
          createdAt: 'x',
        },
        {
          id: 80,
          seq: 6,
          task: null,
          author: null,
          authorCabinetId: 1,
          createdAt: 'y',
        },
      ]);
      const page = await service.tasks(ME.userId, 3, {});
      expect(page).toEqual({
        items: [
          {
            task: card,
            messageId: 81,
            seq: 9,
            author: null,
            authorCabinetId: 1,
            createdAt: 'x',
          },
        ],
        hasMore: false,
      });
    });

    it('should_page_back_from_the_given_card', async () => {
      const query = listQuery([]);
      views.many.mockResolvedValueOnce([]);
      await service.tasks(ME.userId, 3, { beforeSeq: 40 });
      expect(query.andWhere).toHaveBeenCalledWith('m.seq < :beforeSeq', {
        beforeSeq: 40,
      });
    });
  });
});
