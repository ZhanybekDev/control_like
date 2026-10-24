import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ChatObservationPolicy } from './chat-observation.policy';
import { ServerEvent } from '../realtime/realtime.events';
import { StorageService } from '../storage/storage.service';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatFilesService } from './chat-files.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { sha256Of } from './media/hash';
import { makeImage } from './media/image';
import { MediaError } from './media/media-error';
import { packFile } from './media/pack';

jest.mock('./media/hash', () => ({ sha256Of: jest.fn() }));
jest.mock('./media/pack', () => ({ packFile: jest.fn() }));
jest.mock('./media/image', () => ({ makeImage: jest.fn() }));
jest.mock('./media/video', () => ({ makeVideo: jest.fn() }));

const hash = jest.mocked(sha256Of);
const pack = jest.mocked(packFile);
const image = jest.mocked(makeImage);

function attachment(over: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: 'a1',
    uploaderId: 5,
    kind: 'image',
    status: 'processing',
    fileId: null,
    sourceSha256: null,
    s3UploadId: null,
    mime: 'image/jpeg',
    size: 4_000_000,
    originalName: 'IMG_1.jpg',
    partSize: 5_000_000,
    partCount: 1,
    failureReason: null,
    boundAt: null,
    createdAt: new Date('2026-09-28T10:00:00Z'),
    ...over,
  };
}

describe('AttachmentProcessingService', () => {
  let service: AttachmentProcessingService;

  const storage = {
    downloadTo: jest.fn(() => Promise.resolve()),
    deleteMany: jest.fn(() => Promise.resolve()),
  };
  const files = {
    linkExisting: jest.fn(() => Promise.resolve(false)),
    linkSameSource: jest.fn(() => Promise.resolve(false)),
    linkNew: jest.fn(() => Promise.resolve()),
  };
  const realtime = { toUser: jest.fn(), toCabinets: jest.fn() };
  const attachments = {
    find: jest.fn(() => Promise.resolve([])),
    findOne: jest.fn(),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
  };
  const links = { find: jest.fn(() => Promise.resolve([])) };
  const messages = { find: jest.fn(() => Promise.resolve([])) };
  const rooms = { find: jest.fn(() => Promise.resolve([])) };

  beforeEach(async () => {
    jest.clearAllMocks();
    hash.mockResolvedValue('source-hash');
    const module = await Test.createTestingModule({
      providers: [
        AttachmentProcessingService,
        {
          provide: ChatObservationPolicy,
          useValue: { changed: jest.fn(() => Promise.resolve()) },
        },
        { provide: StorageService, useValue: storage },
        { provide: ChatFilesService, useValue: files },
        { provide: RealtimeService, useValue: realtime },
        { provide: getRepositoryToken(ChatAttachment), useValue: attachments },
        {
          provide: getRepositoryToken(ChatMessageAttachment),
          useValue: links,
        },
        { provide: getRepositoryToken(ChatMessage), useValue: messages },
        { provide: getRepositoryToken(ChatRoom), useValue: rooms },
      ],
    }).compile();
    service = module.get(AttachmentProcessingService);
  });

  /** Обработка читает загрузку дважды: до работы и для события после. */
  function processing(row: ChatAttachment): void {
    attachments.findOne
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({ ...row, status: 'ready', file: null });
  }

  it('should_link_a_document_sent_again_without_packing_it_twice', async () => {
    processing(attachment({ kind: 'file', mime: 'text/csv' }));
    files.linkExisting.mockResolvedValueOnce(true);

    await service.enqueue({ id: 'a1', kind: 'file' });

    expect(files.linkExisting).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a1' }),
      'file',
      'source-hash',
    );
    expect(pack).not.toHaveBeenCalled();
    expect(files.linkNew).not.toHaveBeenCalled();
    expect(storage.deleteMany).toHaveBeenCalledWith(['chat/uploads/a1']);
  });

  it('should_pack_a_new_document_and_store_it_with_its_encoding', async () => {
    processing(attachment({ kind: 'file', mime: 'text/csv' }));
    pack.mockResolvedValueOnce({
      path: '/tmp/packed',
      encoding: 'br',
      storedSize: 900,
      size: 10_000,
    });

    await service.enqueue({ id: 'a1', kind: 'file' });

    expect(files.linkNew).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a1' }),
      expect.objectContaining({
        kind: 'file',
        sha256: 'source-hash',
        mime: 'text/csv',
        size: 10_000,
        content: { path: '/tmp/packed', encoding: 'br', storedSize: 900 },
      }),
    );
  });

  it('should_not_reprocess_a_photo_whose_bytes_were_sent_before', async () => {
    processing(attachment());
    files.linkSameSource.mockResolvedValueOnce(true);

    await service.enqueue({ id: 'a1', kind: 'image' });

    expect(files.linkSameSource).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a1' }),
      'source-hash',
    );
    expect(image).not.toHaveBeenCalled();
    expect(attachments.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { sourceSha256: 'source-hash' },
    );
  });

  it('should_reuse_a_stored_photo_that_a_different_source_turned_into', async () => {
    processing(attachment());
    image.mockResolvedValueOnce({
      path: '/tmp/image.webp',
      thumbPath: '/tmp/thumb.webp',
      width: 2560,
      height: 1920,
    });
    hash
      .mockResolvedValueOnce('source-hash')
      .mockResolvedValueOnce('result-hash');
    files.linkExisting.mockResolvedValueOnce(true);

    await service.enqueue({ id: 'a1', kind: 'image' });

    expect(files.linkExisting).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a1' }),
      'image',
      'result-hash',
    );
    expect(files.linkNew).not.toHaveBeenCalled();
  });

  it('should_mark_a_broken_photo_failed_with_a_readable_reason', async () => {
    processing(attachment());
    image.mockRejectedValueOnce(
      new MediaError('Это не изображение или файл повреждён'),
    );

    await service.enqueue({ id: 'a1', kind: 'image' });

    expect(attachments.update).toHaveBeenCalledWith(
      { id: 'a1', status: 'processing' },
      {
        status: 'failed',
        failureReason: 'Это не изображение или файл повреждён',
      },
    );
    expect(realtime.toUser).toHaveBeenCalledWith(
      5,
      ServerEvent.AttachmentUpdated,
      expect.objectContaining({ messageId: null }),
    );
  });

  it('should_drop_the_draft_of_an_upload_removed_before_its_turn', async () => {
    attachments.findOne.mockResolvedValueOnce(null);

    await service.enqueue({ id: 'a1', kind: 'video' });

    expect(storage.downloadTo).not.toHaveBeenCalled();
    expect(storage.deleteMany).toHaveBeenCalledWith(['chat/uploads/a1']);
    expect(realtime.toUser).not.toHaveBeenCalled();
  });

  it('should_tell_the_thread_when_a_file_already_sent_is_ready', async () => {
    processing(attachment());
    files.linkSameSource.mockResolvedValueOnce(true);
    links.find.mockResolvedValueOnce([
      { messageId: 9, attachmentId: 'a1', position: 0 },
    ] as never);
    messages.find.mockResolvedValueOnce([{ id: 9, roomId: 30 }] as never);
    rooms.find.mockResolvedValueOnce([
      { id: 30, cabinetLowId: 1, cabinetHighId: 3 },
    ] as never);

    await service.enqueue({ id: 'a1', kind: 'image' });

    expect(realtime.toCabinets).toHaveBeenCalledWith(
      [1, 3],
      ServerEvent.AttachmentUpdated,
      expect.objectContaining({ messageId: 9 }),
    );
  });

  it('should_process_one_upload_once_even_if_queued_twice', async () => {
    processing(attachment());
    files.linkSameSource.mockResolvedValueOnce(true);

    await Promise.all([
      service.enqueue({ id: 'a1', kind: 'image' }),
      service.enqueue({ id: 'a1', kind: 'image' }),
    ]);

    expect(storage.downloadTo).toHaveBeenCalledTimes(1);
  });
});
