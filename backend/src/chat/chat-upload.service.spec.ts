import {
  BadRequestException,
  ConflictException,
  GoneException,
  ServiceUnavailableException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { StorageService } from '../storage/storage.service';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatAccessService } from './chat-access.service';
import { ChatUploadService, attachmentKindFor } from './chat-upload.service';
import { ChatConfig } from './chat.config';
import { UploadExpectationsService } from './upload-expectations.service';
import { ChatAttachment } from './entities/chat-attachment.entity';

const MB = 1024 * 1024;
const ME = { userId: 5, cabinetId: 1 };

function attachment(over: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: 'a1',
    uploaderId: ME.userId,
    kind: 'image',
    status: 'uploading',
    fileId: null,
    file: null,
    sourceSha256: null,
    s3UploadId: 'up-1',
    mime: 'image/png',
    size: 12 * MB,
    originalName: 'scan.png',
    partSize: 5 * MB,
    partCount: 3,
    failureReason: null,
    boundAt: null,
    createdAt: new Date('2026-09-28T10:00:00Z'),
    ...over,
  };
}

describe('attachmentKindFor', () => {
  it('should_keep_anything_sent_as_a_file_a_file', () => {
    expect(attachmentKindFor('file', 'image/png')).toBe('file');
    expect(attachmentKindFor('file', 'application/pdf')).toBe('file');
  });

  it('should_show_photos_and_videos_sent_as_media', () => {
    expect(attachmentKindFor('media', 'image/jpeg')).toBe('image');
    expect(attachmentKindFor('media', 'VIDEO/MP4')).toBe('video');
  });

  it('should_refuse_svg_as_a_picture_because_it_carries_scripts', () => {
    expect(() => attachmentKindFor('media', 'image/svg+xml')).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('should_refuse_a_document_sent_as_media', () => {
    expect(() => attachmentKindFor('media', 'application/pdf')).toThrow(
      UnsupportedMediaTypeException,
    );
  });
});

describe('ChatUploadService', () => {
  let service: ChatUploadService;

  const access = {
    seated: jest.fn(() => Promise.resolve(ME)),
  };
  const config = { maxFileBytes: 200 * MB, partBytes: 5 * MB };
  const storage = {
    get: jest.fn(() =>
      Promise.resolve({ body: Readable.from([Buffer.alloc(12 * MB)]) }),
    ),
    createMultipart: jest.fn(() => Promise.resolve('up-1')),
    uploadPart: jest.fn(() => Promise.resolve()),
    listParts: jest.fn(),
    completeMultipart: jest.fn(() => Promise.resolve()),
    abortMultipart: jest.fn(() => Promise.resolve()),
    deleteMany: jest.fn(() => Promise.resolve()),
  };
  const processing = { enqueue: jest.fn() };
  const expectations = {
    remember: jest.fn(() => Promise.resolve({ sha256: null, token: 'test' })),
    require: jest.fn(() =>
      Promise.resolve({ sha256: null as string | null, token: 'test' }),
    ),
    forCleanup: jest.fn(() => Promise.resolve(null)),
    forget: jest.fn(() => Promise.resolve()),
  };
  const attachments = {
    existsBy: jest.fn(() => Promise.resolve(false)),
    insert: jest.fn(() => Promise.resolve()),
    findOne: jest.fn(),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
    delete: jest.fn(() => Promise.resolve({ affected: 1 })),
  };
  const manager = {
    query: jest.fn(),
    create: jest.fn((_entity, row: object) => row),
    findOne: attachments.findOne,
    findOneByOrFail: jest.fn(),
    insert: jest.fn((_entity, row: object) => attachments.insert(row)),
    update: jest.fn((_entity, criteria: object, row: object) =>
      attachments.update(criteria, row),
    ),
    delete: jest.fn((_entity, criteria: object) =>
      attachments.delete(criteria),
    ),
  };
  const db = {
    query: jest.fn(),
    transaction: jest.fn((work: (m: typeof manager) => unknown) =>
      work(manager),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ChatUploadService,
        { provide: ChatAccessService, useValue: access },
        { provide: ChatConfig, useValue: config },
        { provide: StorageService, useValue: storage },
        { provide: AttachmentProcessingService, useValue: processing },
        { provide: UploadExpectationsService, useValue: expectations },
        { provide: getDataSourceToken(), useValue: db },
        { provide: getRepositoryToken(ChatAttachment), useValue: attachments },
      ],
    }).compile();
    service = module.get(ChatUploadService);
  });

  describe('start', () => {
    it('should_413_a_file_over_the_limit_before_touching_storage', async () => {
      await expect(
        service.start(ME.userId, {
          as: 'file',
          name: 'big.zip',
          size: 200 * MB + 1,
          mime: 'application/zip',
        }),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
      expect(storage.createMultipart).not.toHaveBeenCalled();
    });

    it('should_abort_multipart_if_the_attachment_cannot_be_persisted', async () => {
      attachments.insert.mockRejectedValueOnce(
        new Error('database write failed'),
      );
      await expect(
        service.start(ME.userId, {
          as: 'file',
          name: 'a.txt',
          size: 3,
          mime: 'text/plain',
        }),
      ).rejects.toThrow('database write failed');
      expect(storage.abortMultipart).toHaveBeenCalledWith(
        expect.stringContaining('chat/uploads/'),
        'up-1',
      );
    });

    it('should_split_the_file_into_parts_of_the_configured_size', async () => {
      const ticket = await service.start(ME.userId, {
        as: 'media',
        name: 'clip.mp4',
        size: 12 * MB,
        mime: 'video/mp4',
      });
      if (!('id' in ticket)) throw new Error('Expected upload ticket');
      expect(ticket.partSize).toBe(5 * MB);
      expect(ticket.partCount).toBe(3);
      expect(storage.createMultipart).toHaveBeenCalledWith(
        `chat/uploads/${ticket.id}`,
        'video/mp4',
      );
      expect(attachments.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'video',
          status: 'uploading',
          uploaderId: ME.userId,
          partCount: 3,
        }),
      );
    });
  });

  describe('putPart', () => {
    it('should_400_a_part_of_the_wrong_size', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      await expect(
        service.putPart(ME.userId, 'a1', 1, Buffer.alloc(4 * MB)),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.uploadPart).not.toHaveBeenCalled();
    });

    it('should_accept_a_shorter_last_part', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      await service.putPart(ME.userId, 'a1', 3, Buffer.alloc(2 * MB));
      expect(storage.uploadPart).toHaveBeenCalledWith(
        'chat/uploads/a1',
        'up-1',
        3,
        expect.any(Buffer),
      );
    });

    it('should_400_a_part_number_out_of_range', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      await expect(
        service.putPart(ME.userId, 'a1', 4, Buffer.alloc(1)),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_409_a_part_for_a_finished_upload', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ status: 'processing', s3UploadId: null }),
      );
      await expect(
        service.putPart(ME.userId, 'a1', 1, Buffer.alloc(5 * MB)),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('complete', () => {
    const allParts = [
      { PartNumber: 2, Size: 5 * MB },
      { PartNumber: 1, Size: 5 * MB },
      { PartNumber: 3, Size: 2 * MB },
    ];

    it.each([
      new GoneException('expired'),
      new ServiceUnavailableException('redis down'),
    ])(
      'should_not_assemble_or_process_without_a_trusted_upload_expectation: %s',
      async (error) => {
        attachments.findOne.mockResolvedValueOnce(attachment());
        expectations.require.mockRejectedValueOnce(error);
        await expect(service.complete(ME.userId, 'a1')).rejects.toBe(error);
        expect(storage.listParts).not.toHaveBeenCalled();
        expect(storage.completeMultipart).not.toHaveBeenCalled();
        expect(processing.enqueue).not.toHaveBeenCalled();
      },
    );

    it('should_400_when_s3_has_not_received_every_part', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      storage.listParts.mockResolvedValueOnce(allParts.slice(0, 2));
      await expect(service.complete(ME.userId, 'a1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(storage.completeMultipart).not.toHaveBeenCalled();
    });

    it('should_assemble_parts_in_order_and_queue_a_photo_for_processing', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      storage.listParts.mockResolvedValueOnce(allParts);
      const view = await service.complete(ME.userId, 'a1');
      const [, , ordered] = storage.completeMultipart.mock
        .calls[0] as unknown as [string, string, { PartNumber: number }[]];
      expect(ordered.map((part) => part.PartNumber)).toEqual([1, 2, 3]);
      expect(view.status).toBe('processing');
      expect(processing.enqueue).toHaveBeenCalledTimes(1);
    });

    // Документ тоже обрабатывается: он сжимается и сверяется с уже
    // хранимыми, чтобы одинаковое не лежало на диске дважды.
    it('should_queue_a_plain_file_for_processing_too', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ kind: 'file', mime: 'application/pdf' }),
      );
      storage.listParts.mockResolvedValueOnce(allParts);
      const view = await service.complete(ME.userId, 'a1');
      expect(view.status).toBe('processing');
      expect(processing.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'a1', kind: 'file' }),
      );
    });

    it('should_return_the_existing_result_on_a_complete_retry', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ status: 'processing', s3UploadId: null }),
      );
      expect((await service.complete(ME.userId, 'a1')).status).toBe(
        'processing',
      );
      expect(storage.completeMultipart).not.toHaveBeenCalled();
    });

    it('should_remove_the_attachment_and_stored_source_when_the_claimed_hash_is_wrong', async () => {
      expectations.require.mockResolvedValueOnce({
        sha256: '0'.repeat(64),
        token: 'test',
      });
      attachments.findOne.mockResolvedValueOnce(
        attachment({
          size: 3,
          partCount: 1,
        }),
      );
      storage.listParts.mockResolvedValueOnce([{ PartNumber: 1, Size: 3 }]);
      storage.get.mockResolvedValueOnce({
        body: Readable.from([Buffer.from('abc')]),
      });
      await expect(service.complete(ME.userId, 'a1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(storage.deleteMany).toHaveBeenCalledWith(['chat/uploads/a1']);
      expect(attachments.delete).toHaveBeenCalledWith({ id: 'a1' });
      expect(processing.enqueue).not.toHaveBeenCalled();
      expect(attachments.update).not.toHaveBeenCalled();
    });

    it('should_accept_only_the_hash_of_received_bytes_before_processing', async () => {
      const hash = createHash('sha256').update('abc').digest('hex');
      expectations.require.mockResolvedValueOnce({
        sha256: hash,
        token: 'test',
      });
      attachments.findOne.mockResolvedValueOnce(
        attachment({
          size: 3,
          partCount: 1,
        }),
      );
      storage.listParts.mockResolvedValueOnce([{ PartNumber: 1, Size: 3 }]);
      storage.get.mockResolvedValueOnce({
        body: Readable.from([Buffer.from('abc')]),
      });
      await service.complete(ME.userId, 'a1');
      expect(attachments.update).toHaveBeenCalledWith(
        { id: 'a1' },
        expect.objectContaining({ sourceSha256: hash }),
      );
      expect(processing.enqueue).toHaveBeenCalledTimes(1);
    });

    it('should_resume_after_s3_completed_but_database_commit_was_interrupted', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      storage.listParts.mockRejectedValueOnce(
        Object.assign(new Error('gone'), { name: 'NoSuchUpload' }),
      );
      expect((await service.complete(ME.userId, 'a1')).status).toBe(
        'processing',
      );
      expect(storage.completeMultipart).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('should_409_cancelling_a_file_that_was_already_sent', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ status: 'ready', boundAt: new Date() }),
      );
      await expect(service.cancel(ME.userId, 'a1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(attachments.delete).not.toHaveBeenCalled();
    });

    it('should_abort_the_upload_and_drop_its_draft_object', async () => {
      attachments.findOne.mockResolvedValueOnce(attachment());
      await service.cancel(ME.userId, 'a1');
      expect(storage.abortMultipart).toHaveBeenCalledWith(
        'chat/uploads/a1',
        'up-1',
      );
      expect(storage.deleteMany).toHaveBeenCalledWith(['chat/uploads/a1']);
      expect(attachments.delete).toHaveBeenCalledWith({ id: 'a1' });
    });
  });

  describe('readable', () => {
    it('should_hide_an_unsent_file_from_everyone_but_its_uploader', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ uploaderId: 99, status: 'processing', s3UploadId: null }),
      );
      await expect(service.readable(ME.userId, 'a1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.query).not.toHaveBeenCalled();
    });

    it('should_hide_a_sent_file_no_live_message_of_my_threads_shows', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({ uploaderId: 99, boundAt: new Date() }),
      );
      db.query.mockResolvedValueOnce([{ visible: false }]);
      await expect(service.readable(ME.userId, 'a1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.query).toHaveBeenCalledWith(expect.any(String), [
        'a1',
        ME.cabinetId,
      ]);
    });

    it('should_give_a_sent_file_to_someone_seated_in_a_thread_that_shows_it', async () => {
      const row = attachment({ uploaderId: 99, boundAt: new Date() });
      attachments.findOne.mockResolvedValueOnce(row);
      db.query.mockResolvedValueOnce([{ visible: true }]);
      await expect(service.readable(ME.userId, 'a1')).resolves.toBe(row);
    });
  });
});
