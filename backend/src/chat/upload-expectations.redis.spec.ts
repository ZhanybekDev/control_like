import { ConfigService } from '@nestjs/config';
import { createClient } from '@redis/client';
import { randomUUID } from 'node:crypto';
import {
  UploadExpectationsService,
  UPLOAD_DRAFT_TTL_SECONDS,
} from './upload-expectations.service';

jest.setTimeout(15_000);
const USER_ID = 790001;
const SHA = 'a'.repeat(64);

describe('Upload expectations — real Redis', () => {
  let service: UploadExpectationsService;
  let redis: ReturnType<typeof createClient>;
  const keys: string[] = [];
  const upload = () => {
    const id = randomUUID();
    keys.push(`chat:upload:expectation:v1:${USER_ID}:${id}`);
    return { id, key: keys.at(-1)! };
  };

  beforeAll(async () => {
    const config = new ConfigService();
    redis = createClient({ url: config.getOrThrow<string>('REDIS_URL') });
    redis.on('error', (error: Error) => {
      throw error;
    });
    await redis.connect();
    service = new UploadExpectationsService(config);
    await service.onModuleInit();
  });
  afterEach(async () => {
    if (keys.length) await redis.del(keys.splice(0));
  });
  afterAll(() => {
    service?.onModuleDestroy();
    if (redis?.isOpen) redis.destroy();
  });

  it('stores an expected hash for 24 hours under user and upload id', async () => {
    const { id, key } = upload();
    const state = await service.remember(USER_ID, id, SHA);
    expect(await service.require(USER_ID, id)).toEqual(state);
    expect(state.sha256).toBe(SHA);
    expect(await redis.ttl(key)).toBeGreaterThan(UPLOAD_DRAFT_TTL_SECONDS - 3);
    await expect(service.require(USER_ID + 1, id)).rejects.toMatchObject({
      status: 410,
    });
  });

  it('records an explicit null for legacy uploads, distinct from an absent key', async () => {
    const { id } = upload();
    await service.remember(USER_ID, id, undefined);
    expect((await service.require(USER_ID, id)).sha256).toBeNull();
    await expect(service.require(USER_ID, randomUUID())).rejects.toMatchObject({
      status: 410,
    });
  });

  it('does not extend TTL when a request is retried', async () => {
    const { id, key } = upload();
    await service.remember(USER_ID, id, SHA);
    await redis.pExpire(key, 10_000);
    await service.require(USER_ID, id);
    expect(await redis.pTTL(key)).toBeLessThanOrEqual(10_000);
  });

  it('rejects actual expiry instead of skipping hash verification', async () => {
    const { id, key } = upload();
    await service.remember(USER_ID, id, SHA);
    await redis.pExpire(key, 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await expect(service.require(USER_ID, id)).rejects.toMatchObject({
      status: 410,
    });
  });

  it('does not let late cleanup remove a replacement with the same upload id', async () => {
    const { id } = upload();
    const first = await service.remember(USER_ID, id, SHA);
    const second = await service.remember(USER_ID, id, 'b'.repeat(64));
    await service.forget(USER_ID, id, first);
    expect(await service.require(USER_ID, id)).toEqual(second);
    await service.forget(USER_ID, id, second);
    expect(await service.find(USER_ID, id)).toBeNull();
  });

  it('rejects corrupted state instead of treating it as legacy', async () => {
    const { id, key } = upload();
    await redis.set(key, '{bad-json');
    await expect(service.require(USER_ID, id)).rejects.toMatchObject({
      status: 503,
    });
    await redis.set(key, JSON.stringify({ token: 'test' }));
    await expect(service.require(USER_ID, id)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('returns explicit 503 for reads and writes without a Redis connection', async () => {
    const disconnected = new UploadExpectationsService(new ConfigService());
    const { id } = upload();
    try {
      await expect(
        disconnected.remember(USER_ID, id, SHA),
      ).rejects.toMatchObject({ status: 503 });
      await expect(disconnected.require(USER_ID, id)).rejects.toMatchObject({
        status: 503,
      });
      // Отмена и уже подтверждённый COMMIT не должны зависеть от удаления кэша.
      expect(await disconnected.forCleanup(USER_ID, id)).toBeNull();
      await expect(
        disconnected.forget(USER_ID, id, { sha256: SHA, token: 'test' }),
      ).resolves.toBeUndefined();
    } finally {
      disconnected.onModuleDestroy();
    }
  });
});
