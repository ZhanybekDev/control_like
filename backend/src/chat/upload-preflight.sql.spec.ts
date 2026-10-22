import { BadRequestException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { ConfigService } from '@nestjs/config';
import { UploadExpectationsService } from './upload-expectations.service';
import { StorageService } from '../storage/storage.service';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatAccessService } from './chat-access.service';
import { ChatConfig } from './chat.config';
import { ChatUploadService, REUSABLE_UPLOAD_SQL } from './chat-upload.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatFile } from './entities/chat-file.entity';

jest.setTimeout(30_000);
const HASH = createHash('sha256').update('abc').digest('hex');
const ACTOR = { userId: 5, cabinetId: 11 };
const dto = () => ({
  as: 'file' as const,
  name: 'copy.txt',
  size: 3,
  mime: 'text/plain',
  sourceSha256: HASH,
  uploadId: randomUUID(),
});

// Свой изолированный schema: ни рабочие данные, ни соседние SQL suite не меняются.
describe('upload preflight — PostgreSQL', () => {
  let db: DataSource;
  let admin: DataSource;
  let service: ChatUploadService;
  let expectations: UploadExpectationsService;
  const schema = `upload_test_${randomUUID().replaceAll('-', '')}`;
  const objects = new Map<string, Buffer>();
  const storage = {
    createMultipart: jest.fn(() => Promise.resolve('multipart')),
    abortMultipart: jest.fn(() => Promise.resolve()),
    listParts: jest.fn(() => Promise.resolve([{ PartNumber: 1, Size: 3 }])),
    completeMultipart: jest.fn((key: string) => {
      objects.set(key, Buffer.from('abc'));
      return Promise.resolve();
    }),
    get: jest.fn((key: string) =>
      Promise.resolve({
        body: Readable.from([objects.get(key)!]),
      }),
    ),
    deleteMany: jest.fn((keys: string[]) => {
      keys.forEach((key) => objects.delete(key));
      return Promise.resolve();
    }),
  };
  const processing = { enqueue: jest.fn() };

  beforeAll(async () => {
    const database = process.env.TEST_DB_DATABASE ?? 'control_like_test';
    if (!database.endsWith('_test'))
      throw new Error('Only a test database is allowed');
    admin = new DataSource({
      ...dataSourceOptions,
      database,
      entities: [],
      migrations: [],
    });
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = new DataSource({
      ...dataSourceOptions,
      database,
      schema,
      entities: [ChatAttachment, ChatFile],
      migrations: [],
      synchronize: true,
      extra: { options: `-c search_path=${schema}` },
    });
    await db.initialize();
    await db.query(
      `CREATE INDEX "IDX_chat_attachment_source" ON chat_attachment (kind,"sourceSha256") WHERE "fileId" IS NOT NULL`,
    );
    await db.query(
      `CREATE UNIQUE INDEX "UQ_chat_file_content" ON chat_file(kind,sha256)`,
    );
    await db.query(`CREATE TABLE chat_room(id int PRIMARY KEY, "cabinetLowId" int, "cabinetHighId" int);
      CREATE TABLE chat_message(id int PRIMARY KEY, "roomId" int, "deletedAt" timestamptz);
      CREATE TABLE chat_message_attachment("messageId" int, "attachmentId" uuid);
      INSERT INTO chat_room VALUES (1,11,12),(2,21,22)`);
    expectations = new UploadExpectationsService(new ConfigService());
    await expectations.onModuleInit();
    service = new ChatUploadService(
      { seated: () => Promise.resolve(ACTOR) } as ChatAccessService,
      {
        maxFileBytes: 200 * 1024 * 1024,
        partBytes: 5 * 1024 * 1024,
      } as ChatConfig,
      storage as unknown as StorageService,
      processing as unknown as AttachmentProcessingService,
      expectations,
      db,
      db.getRepository(ChatAttachment),
    );
  });
  beforeEach(async () => {
    jest.clearAllMocks();
    objects.clear();
    await db.query(
      'TRUNCATE chat_message_attachment, chat_message, chat_attachment, chat_file CASCADE',
    );
  });
  afterEach(async () => {
    const rows = await db.getRepository(ChatAttachment).find();
    for (const row of rows) {
      const state = await expectations.find(row.uploaderId, row.id);
      if (state) await expectations.forget(row.uploaderId, row.id, state);
    }
  });
  afterAll(async () => {
    expectations?.onModuleDestroy();
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  async function seed(over: Partial<ChatAttachment> = {}) {
    const file = await db.getRepository(ChatFile).save({
      id: randomUUID(),
      kind: 'file',
      sha256: HASH,
      objectKey: 'fixture/content',
      mime: 'text/plain',
      size: 3,
      storedSize: 3,
      linkedAt: new Date(0),
    });
    const attachment = await db.getRepository(ChatAttachment).save({
      id: randomUUID(),
      uploaderId: ACTOR.userId,
      kind: 'file',
      status: 'ready',
      fileId: file.id,
      sourceSha256: HASH,
      mime: 'text/plain',
      size: 3,
      originalName: 'original.txt',
      partSize: 10,
      partCount: 1,
      ...over,
    });
    return { file, attachment };
  }
  async function sent(id: string, roomId: number, deleted = false) {
    await db.query('INSERT INTO chat_message VALUES (1,$1,$2)', [
      roomId,
      deleted ? new Date() : null,
    ]);
    await db.query('INSERT INTO chat_message_attachment VALUES (1,$1)', [id]);
    await db.getRepository(ChatAttachment).update(id, { boundAt: new Date() });
  }

  it('reuses an own ready draft under a new name without S3 and touches its file', async () => {
    const { file } = await seed();
    const result = await service.start(ACTOR.userId, dto());
    expect(result.status).toBe('attached');
    if (result.status !== 'attached') throw new Error('Expected hit');
    expect(result.attachment.name).toBe('copy.txt');
    expect(
      (
        await db
          .getRepository(ChatAttachment)
          .findOneByOrFail({ id: result.attachment.id })
      ).fileId,
    ).toBe(file.id);
    expect(storage.createMultipart).not.toHaveBeenCalled();
    expect(
      (
        await db.getRepository(ChatFile).findOneByOrFail({ id: file.id })
      ).linkedAt.getTime(),
    ).toBeGreaterThan(0);
  });

  it('allows a live message in an accessible room', async () => {
    const { attachment } = await seed({ uploaderId: 99 });
    await sent(attachment.id, 1);
    expect((await service.start(ACTOR.userId, dto())).status).toBe('attached');
  });

  it.each([
    'foreign-draft',
    'foreign-room',
    'deleted-message',
    'failed',
    'processing',
    'no-file',
    'no-source',
    'wrong-kind',
    'wrong-size',
  ])('requires the same normal upload for %s', async (scenario) => {
    const { attachment } = await seed({
      uploaderId: scenario.startsWith('foreign') ? 99 : ACTOR.userId,
    });
    if (scenario === 'foreign-room') await sent(attachment.id, 2);
    if (scenario === 'deleted-message') await sent(attachment.id, 1, true);
    const changes: Record<string, Partial<ChatAttachment>> = {
      failed: { status: 'failed' },
      processing: { status: 'processing' },
      'no-file': { fileId: null },
      'no-source': { sourceSha256: null },
      'wrong-kind': { kind: 'image' },
      'wrong-size': { size: 4 },
    };
    if (changes[scenario])
      await db
        .getRepository(ChatAttachment)
        .update(attachment.id, changes[scenario]);
    const request = dto();
    expect(await service.start(ACTOR.userId, request)).toEqual({
      status: 'need_upload',
      id: request.uploadId,
      partSize: 5 * 1024 * 1024,
      partCount: 1,
    });
  });

  it('serializes concurrent retries into one multipart and one attachment', async () => {
    const request = dto();
    const results = await Promise.all([
      service.start(5, request),
      service.start(5, request),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(storage.createMultipart).toHaveBeenCalledTimes(1);
    expect(await db.getRepository(ChatAttachment).count()).toBe(1);
  });

  it('does not let a different user take over a retry id', async () => {
    const request = dto();
    await service.start(5, request);
    await expect(service.start(99, request)).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.getRepository(ChatAttachment).count()).toBe(1);
  });

  it('requires upload if GC already removed the source and file', async () => {
    const { file, attachment } = await seed();
    await db.transaction(async (manager) => {
      await manager.delete(ChatAttachment, attachment.id);
      await manager.delete(ChatFile, file.id);
    });
    expect((await service.start(5, dto())).status).toBe('need_upload');
  });

  it('returns one attachment on concurrent reuse retries', async () => {
    await seed();
    const request = dto();
    const results = await Promise.all([
      service.start(5, request),
      service.start(5, request),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(await db.getRepository(ChatAttachment).count()).toBe(2);
  });

  it('commits removal on mismatch, with no attachment or stored source left', async () => {
    const request = { ...dto(), sourceSha256: '0'.repeat(64) };
    await service.start(5, request);
    await expect(service.complete(5, request.uploadId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(await db.getRepository(ChatAttachment).count()).toBe(0);
    expect(objects.size).toBe(0);
    expect(processing.enqueue).not.toHaveBeenCalled();
  });

  it('preserves legacy ticket shape and records a server hash for old clients', async () => {
    const request = {
      as: 'file' as const,
      name: 'old.txt',
      size: 3,
      mime: 'text/plain',
    };
    const ticket = await service.start(5, request);
    expect(Object.keys(ticket).sort()).toEqual(['id', 'partCount', 'partSize']);
    if (!('id' in ticket)) throw new Error('Expected ticket');
    await service.complete(5, ticket.id);
    expect(
      (
        await db
          .getRepository(ChatAttachment)
          .findOneByOrFail({ id: ticket.id })
      ).sourceSha256,
    ).toBe(HASH);
  });

  it('refuses a missing expectation instead of treating it as an old client', async () => {
    const request = dto();
    await service.start(5, request);
    const state = await expectations.require(5, request.uploadId);
    await expectations.forget(5, request.uploadId, state);
    await expect(service.complete(5, request.uploadId)).rejects.toMatchObject({
      status: 410,
    });
    expect(storage.completeMultipart).not.toHaveBeenCalled();
    expect(processing.enqueue).not.toHaveBeenCalled();
    expect(
      (
        await db
          .getRepository(ChatAttachment)
          .findOneByOrFail({ id: request.uploadId })
      ).status,
    ).toBe('uploading');
  });

  it('removes temporary state on success and on mismatch', async () => {
    for (const sourceSha256 of [HASH, '0'.repeat(64)]) {
      const request = { ...dto(), sourceSha256 };
      await service.start(5, request);
      try {
        await service.complete(5, request.uploadId);
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
      }
      expect(await expectations.find(5, request.uploadId)).toBeNull();
    }
  });

  it('serializes retry start with complete so cleanup cannot turn success into expiry', async () => {
    const request = dto();
    await service.start(5, request);
    const [retry, completed] = await Promise.all([
      service.start(5, request),
      service.complete(5, request.uploadId),
    ]);
    expect(['need_upload', 'attached']).toContain(retry.status);
    expect(completed.status).toBe('processing');
    expect(await expectations.find(5, request.uploadId)).toBeNull();
  });

  it('makes concurrent complete calls idempotent', async () => {
    const request = dto();
    await service.start(5, request);
    const results = await Promise.all([
      service.complete(5, request.uploadId),
      service.complete(5, request.uploadId),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(storage.completeMultipart).toHaveBeenCalledTimes(1);
  });

  it('locks an existing file until the new reference is committed', async () => {
    const { file } = await seed();
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(REUSABLE_UPLOAD_SQL, ['file', HASH, 3, 5, 11]);
      // GC использует DELETE с повторной проверкой; даже прямой DELETE должен
      // ждать блокировку, а не удалить байты до INSERT новой ссылки.
      const collector = db.createQueryRunner();
      await collector.connect();
      await collector.startTransaction();
      try {
        await collector.query("SET LOCAL lock_timeout = '100ms'");
        await expect(
          collector.manager.delete(ChatFile, file.id),
        ).rejects.toMatchObject({ code: '55P03' });
      } finally {
        await collector.rollbackTransaction();
        await collector.release();
      }
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('reuses old source mappings without adding a PostgreSQL column', async () => {
    const { attachment, file } = await seed();
    expect((await service.start(5, dto())).status).toBe('attached');
    const restored = await db
      .getRepository(ChatAttachment)
      .findOneByOrFail({ id: attachment.id });
    expect(restored.fileId).toBe(file.id);
    expect(restored.sourceSha256).toBe(HASH);
    const [{ n }] = await db.query<{ n: number }[]>(
      `SELECT count(*)::int n FROM information_schema.columns
       WHERE table_schema=$1 AND table_name='chat_attachment' AND column_name='expectedSourceSha256'`,
      [schema],
    );
    expect(n).toBe(0);
  });

  it('uses the existing source index at realistic volume', async () => {
    const { file } = await seed();
    await db.query(
      `INSERT INTO chat_attachment
      (id,"uploaderId",kind,status,"fileId","sourceSha256",mime,size,"originalName","partSize","partCount")
      SELECT gen_random_uuid(),99,'file','ready',$1,md5(i::text)||md5(i::text),
        'text/plain',3,'noise',10,1 FROM generate_series(1,50000) i`,
      [file.id],
    );
    await db.query('ANALYZE chat_attachment');
    const plan: unknown = await db.query(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${REUSABLE_UPLOAD_SQL}`,
      ['file', HASH, 3, 5, 11],
    );
    expect(JSON.stringify(plan)).toContain('IDX_chat_attachment_source');
  });
});
