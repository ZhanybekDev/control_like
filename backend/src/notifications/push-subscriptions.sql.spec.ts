import { NotificationsService } from './notifications.service';
import { Notification } from './notification.entity';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { User } from '../users/entities/user.entity';
import { AddPushAccountState1792440000000 } from '../migrations/1792440000000-AddPushAccountState';
import { NotificationsConfig } from './notifications.config';
import { PushSubscription } from './push-subscription.entity';
import { browserBindingHash, WebPushService } from './web-push.service';

jest.setTimeout(120_000);
const PREFIX = `push-test-${randomUUID()}`;
describe('Push-подписки и миграция — PostgreSQL', () => {
  let db: DataSource;
  let push: WebPushService;
  let first: User;
  let second: User;
  const bindingA = browserBindingHash('a'.repeat(43))!;
  const bindingB = browserBindingHash('b'.repeat(43))!;
  const subscription = (name: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${PREFIX}-${name}`,
    p256dh: 'key',
    auth: 'secret',
    userAgent: 'SQL test',
  });
  const enabled = async (userId: number): Promise<boolean> =>
    (await db.getRepository(User).findOneByOrFail({ id: userId }))
      .notificationsEnabled;
  beforeAll(async () => {
    db = new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
    });
    await db.initialize();
    await db.runMigrations();
    push = new WebPushService(
      new NotificationsConfig(
        new ConfigService({
          CHAT_TG_DIGEST_DELAY_MIN: '5',
          VAPID_PUBLIC_KEY: 'public',
          VAPID_PRIVATE_KEY: 'private',
          VAPID_SUBJECT: 'mailto:dev@example.com',
        }),
      ),
      db.getRepository(PushSubscription),
    );
  });
  beforeEach(async () => {
    const users = db.getRepository(User);
    first = await users.save(
      users.create({ username: `${PREFIX}-a`, passwordHash: 'unused' }),
    );
    second = await users.save(
      users.create({ username: `${PREFIX}-b`, passwordHash: 'unused' }),
    );
  });
  afterEach(async () => {
    await db.query('DELETE FROM "user" WHERE username LIKE $1', [`${PREFIX}%`]);
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  it('сохраняет true до удаления последнего устройства', async () => {
    expect(await enabled(first.id)).toBe(false);
    await push.subscribe(first.id, subscription('phone'), bindingA);
    await push.subscribe(first.id, subscription('laptop'), bindingB);
    await push.revokeBrowser(bindingA);
    expect(await enabled(first.id)).toBe(true);
    expect(await push.state(first.id, bindingA)).toEqual({
      notificationsEnabled: true,
      browserSubscribed: false,
    });
    await push.revokeBrowser(bindingB);
    expect(await enabled(first.id)).toBe(false);
  });
  it('перенос endpoint пересчитывает обоих владельцев', async () => {
    await push.subscribe(first.id, subscription('shared'), bindingA);
    await push.subscribe(second.id, subscription('shared'), bindingA);
    expect(await enabled(first.id)).toBe(false);
    expect(await enabled(second.id)).toBe(true);
    await push.unsubscribe(first.id, subscription('shared').endpoint);
    expect(
      await db
        .getRepository(PushSubscription)
        .countBy({ endpoint: subscription('shared').endpoint }),
    ).toBe(1);
  });
  it('конкурентные операции не рассинхронизируют агрегат', async () => {
    await push.subscribe(first.id, subscription('old'), bindingA);
    await Promise.all([
      push.revokeBrowser(bindingA),
      push.subscribe(first.id, subscription('new'), bindingB),
    ]);
    expect(await enabled(first.id)).toBe(true);
    await Promise.all([
      push.revokeBrowser(bindingB),
      push.subscribe(second.id, subscription('new'), bindingA),
    ]);
    for (const user of [first, second])
      expect(await enabled(user.id)).toBe(
        (await db
          .getRepository(PushSubscription)
          .countBy({ userId: user.id })) > 0,
      );
  });
  it('legacy-подписка привязывается без изменения endpoint и ключей', async () => {
    const legacy = await db
      .getRepository(PushSubscription)
      .save({ userId: first.id, ...subscription('legacy') });
    await push.subscribe(first.id, subscription('legacy'), bindingA);
    expect(
      await db
        .getRepository(PushSubscription)
        .findOneByOrFail({ id: legacy.id }),
    ).toMatchObject({
      endpoint: legacy.endpoint,
      p256dh: legacy.p256dh,
      auth: legacy.auth,
      browserBinding: bindingA,
    });
  });
  it('миграция сохраняет подписки и делает backfill', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    const schema = `push_migration_${randomUUID().replaceAll('-', '')}`;
    try {
      await runner.query(`CREATE SCHEMA "${schema}"`);
      await runner.query(`SET LOCAL search_path TO "${schema}"`);
      await runner.query('CREATE TABLE "user" (id int PRIMARY KEY)');
      await runner.query(
        'CREATE TABLE push_subscription (id int PRIMARY KEY, "userId" int, endpoint text, p256dh text, auth text)',
      );
      await runner.query('INSERT INTO "user" VALUES (1), (2)');
      await runner.query(
        "INSERT INTO push_subscription VALUES (10, 1, 'endpoint', 'key', 'auth')",
      );
      const migration = new AddPushAccountState1792440000000();
      await migration.up(runner);
      expect(
        await runner.query(
          'SELECT id, notifications_enabled FROM "user" ORDER BY id',
        ),
      ).toEqual([
        { id: 1, notifications_enabled: true },
        { id: 2, notifications_enabled: false },
      ]);
      expect(await runner.query('SELECT * FROM push_subscription')).toEqual([
        {
          id: 10,
          userId: 1,
          endpoint: 'endpoint',
          p256dh: 'key',
          auth: 'auth',
          browserBinding: null,
        },
      ]);
      await migration.down(runner);
      expect(
        await runner.query('SELECT endpoint FROM push_subscription'),
      ).toEqual([{ endpoint: 'endpoint' }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
  it('полный текст доступен только получателю и не меняет колокольчик', async () => {
    const service = new NotificationsService(
      db.getRepository(Notification),
      { toUser: () => undefined } as never,
      push,
      {} as never,
    );
    const body = 'Полный текст '.repeat(400) + 'Важное окончание';
    const link = await service.storeExternalMessage(first.id, {
      title: 'Рассылка',
      body,
      link: '/posts/7',
    });
    const id = Number(link.split('/').at(-1));
    expect(await service.externalMessage(first.id, id)).toEqual({
      id,
      title: 'Рассылка',
      body,
      link: '/posts/7',
    });
    await expect(service.externalMessage(second.id, id)).rejects.toThrow(
      'Сообщение не найдено',
    );
    expect(await service.unreadCount(first.id)).toBe(0);
    expect((await service.list(first.id)).items).toEqual([]);
    await db.getRepository(Notification).save({
      userId: first.id,
      kind: 'task_status',
      title: 'Колокольчик',
      body: 'Текст',
      link: '/tasks/1',
    });
    expect(await service.unreadCount(first.id)).toBe(1);
    expect((await service.list(first.id)).items).toHaveLength(1);
    expect(await service.markAllRead(first.id)).toBe(0);
    expect(
      (await db.getRepository(Notification).findOneByOrFail({ id })).readAt,
    ).toBeNull();
    await expect(service.markRead(first.id, id)).rejects.toThrow(
      'Уведомление не найдено',
    );
  });
});
