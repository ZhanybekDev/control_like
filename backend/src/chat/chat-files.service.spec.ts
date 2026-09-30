import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { StorageService } from '../storage/storage.service';
import {
  AttachmentGoneError,
  ChatFilesService,
  downloadName,
  withExtension,
  type NewFile,
} from './chat-files.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatFile } from './entities/chat-file.entity';

function attachment(over: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: 'a1',
    uploaderId: 5,
    kind: 'image',
    status: 'processing',
    fileId: null,
    sourceSha256: 'src',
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

const PHOTO: NewFile = {
  kind: 'image',
  sha256: 'b'.repeat(64),
  mime: 'image/webp',
  size: 300_000,
  width: 2560,
  height: 1920,
  durationMs: null,
  content: { path: '/tmp/x/image.webp', encoding: null, storedSize: 300_000 },
  thumbPath: '/tmp/x/thumb.webp',
  posterPath: null,
};

describe('downloadName', () => {
  it('should_keep_a_documents_own_name', () => {
    expect(
      downloadName('Акт.docx', { kind: 'file', mime: 'application/msword' }),
    ).toBe('Акт.docx');
  });

  it('should_rename_a_photo_and_a_video_to_what_they_became', () => {
    expect(
      downloadName('IMG_1.HEIC', { kind: 'image', mime: 'image/webp' }),
    ).toBe('IMG_1.webp');
    expect(downloadName('clip.mov', { kind: 'video', mime: 'video/mp4' })).toBe(
      'clip.mp4',
    );
  });

  it('should_fail_loudly_on_a_stored_type_without_an_extension', () => {
    expect(() =>
      downloadName('x.png', { kind: 'image', mime: 'image/png' }),
    ).toThrow();
  });
});

describe('withExtension', () => {
  it('should_add_an_extension_to_a_name_without_one', () => {
    expect(withExtension('scan', '.webp')).toBe('scan.webp');
  });

  it('should_not_outgrow_the_column_when_the_extension_gets_longer', () => {
    const name = `${'я'.repeat(251)}.jpg`;
    const renamed = withExtension(name, '.webp');
    expect([...renamed]).toHaveLength(255);
    expect(renamed.endsWith('.webp')).toBe(true);
  });
});

describe('ChatFilesService', () => {
  let service: ChatFilesService;

  const storage = {
    putFile: jest.fn(() => Promise.resolve()),
    deleteMany: jest.fn(() => Promise.resolve()),
  };
  const builder = {
    update: () => builder,
    set: () => builder,
    where: () => builder,
    andWhere: () => builder,
    returning: () => builder,
    insert: () => builder,
    into: () => builder,
    values: () => builder,
    orUpdate: () => builder,
    delete: () => builder,
    orderBy: () => builder,
    take: () => builder,
    execute: jest.fn(),
    getMany: jest.fn(),
  };
  const manager = {
    createQueryBuilder: () => builder,
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
  };
  const db = {
    transaction: jest.fn((work: (m: typeof manager) => Promise<unknown>) =>
      work(manager),
    ),
  };
  const files = { createQueryBuilder: () => builder };
  const attachments = { findOne: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    builder.execute.mockReset();
    builder.getMany.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        ChatFilesService,
        { provide: StorageService, useValue: storage },
        { provide: getDataSourceToken(), useValue: db },
        { provide: getRepositoryToken(ChatFile), useValue: files },
        { provide: getRepositoryToken(ChatAttachment), useValue: attachments },
      ],
    }).compile();
    service = module.get(ChatFilesService);
  });

  describe('linkExisting', () => {
    it('should_say_no_when_such_content_is_not_stored', async () => {
      builder.execute.mockResolvedValueOnce({ raw: [] });
      await expect(
        service.linkExisting(attachment(), 'image', PHOTO.sha256),
      ).resolves.toBe(false);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('should_point_the_upload_at_the_stored_file_under_its_new_name', async () => {
      builder.execute.mockResolvedValueOnce({
        raw: [{ id: 'f1', kind: 'image', mime: 'image/webp' }],
      });
      await expect(
        service.linkExisting(attachment(), 'image', PHOTO.sha256),
      ).resolves.toBe(true);
      expect(manager.update).toHaveBeenCalledWith(
        ChatAttachment,
        { id: 'a1', status: 'processing' },
        expect.objectContaining({
          fileId: 'f1',
          status: 'ready',
          originalName: 'IMG_1.webp',
        }),
      );
      expect(storage.putFile).not.toHaveBeenCalled();
    });

    it('should_report_an_upload_removed_while_it_was_processed', async () => {
      builder.execute.mockResolvedValueOnce({
        raw: [{ id: 'f1', kind: 'image', mime: 'image/webp' }],
      });
      manager.update.mockResolvedValueOnce({ affected: 0 });
      await expect(
        service.linkExisting(attachment(), 'image', PHOTO.sha256),
      ).rejects.toBeInstanceOf(AttachmentGoneError);
    });
  });

  describe('linkSameSource', () => {
    it('should_reuse_the_file_of_an_earlier_upload_of_the_same_bytes', async () => {
      attachments.findOne.mockResolvedValueOnce(
        attachment({
          id: 'a0',
          status: 'ready',
          fileId: 'f1',
          file: { kind: 'image', sha256: PHOTO.sha256 } as ChatFile,
        }),
      );
      builder.execute.mockResolvedValueOnce({
        raw: [{ id: 'f1', kind: 'image', mime: 'image/webp' }],
      });
      await expect(service.linkSameSource(attachment(), 'src')).resolves.toBe(
        true,
      );
      expect(manager.update).toHaveBeenCalledWith(
        ChatAttachment,
        { id: 'a1', status: 'processing' },
        expect.objectContaining({ fileId: 'f1' }),
      );
    });

    it('should_say_no_for_a_source_never_seen_before', async () => {
      attachments.findOne.mockResolvedValueOnce(null);
      await expect(service.linkSameSource(attachment(), 'src')).resolves.toBe(
        false,
      );
    });
  });

  describe('linkNew', () => {
    it('should_store_the_file_and_keep_its_objects', async () => {
      builder.execute.mockImplementationOnce(() =>
        Promise.resolve({
          raw: [{ id: idOfStoredContent(), kind: 'image', mime: 'image/webp' }],
        }),
      );
      await service.linkNew(attachment(), PHOTO);
      expect(storage.putFile).toHaveBeenCalledTimes(2);
      expect(storage.deleteMany).not.toHaveBeenCalled();
    });

    it('should_keep_the_twin_stored_in_parallel_and_drop_its_own_objects', async () => {
      builder.execute.mockResolvedValueOnce({
        raw: [{ id: 'twin', kind: 'image', mime: 'image/webp' }],
      });
      await service.linkNew(attachment(), PHOTO);
      const written = storedKeys();
      expect(storage.deleteMany).toHaveBeenCalledWith(written);
      expect(manager.update).toHaveBeenCalledWith(
        ChatAttachment,
        { id: 'a1', status: 'processing' },
        expect.objectContaining({ fileId: 'twin' }),
      );
    });

    it('should_drop_uploaded_objects_when_the_file_could_not_be_recorded', async () => {
      builder.execute.mockRejectedValueOnce(new Error('db down'));
      await expect(service.linkNew(attachment(), PHOTO)).rejects.toThrow(
        'db down',
      );
      expect(storage.deleteMany).toHaveBeenCalledWith(storedKeys());
    });

    it('should_store_a_packed_document_with_its_encoding', async () => {
      builder.execute.mockImplementationOnce(() =>
        Promise.resolve({
          raw: [{ id: idOfStoredContent(), kind: 'file', mime: 'text/csv' }],
        }),
      );
      await service.linkNew(
        attachment({ kind: 'file', originalName: 'a.csv' }),
        {
          ...PHOTO,
          kind: 'file',
          mime: 'text/csv',
          content: { path: '/tmp/x/packed', encoding: 'br', storedSize: 1000 },
          thumbPath: null,
        },
      );
      expect(storage.putFile).toHaveBeenCalledWith(
        expect.stringMatching(/^chat\/files\/.+\/content$/),
        '/tmp/x/packed',
        'text/csv',
        { contentEncoding: 'br' },
      );
    });
  });

  describe('collectGarbage', () => {
    it('should_delete_objects_only_of_files_it_actually_removed', async () => {
      builder.getMany.mockResolvedValueOnce([
        { id: 'f1', objectKey: 'k1', thumbKey: 't1', posterKey: null },
        { id: 'f2', objectKey: 'k2', thumbKey: null, posterKey: null },
      ]);
      builder.execute
        .mockResolvedValueOnce({ affected: 1 })
        // На f2 успела сослаться новая загрузка — строка осталась.
        .mockResolvedValueOnce({ affected: 0 });
      await expect(service.collectGarbage()).resolves.toBe(1);
      expect(storage.deleteMany).toHaveBeenCalledTimes(1);
      expect(storage.deleteMany).toHaveBeenCalledWith(['k1', 't1']);
    });
  });

  /** id, под которым linkNew положил объекты, — из ключа первого putFile. */
  function idOfStoredContent(): string {
    const [key] = storage.putFile.mock.calls[0] as unknown as [string];
    return key.split('/')[2];
  }

  function storedKeys(): string[] {
    return (storage.putFile.mock.calls as unknown as [string][]).map(
      ([key]) => key,
    );
  }
});
