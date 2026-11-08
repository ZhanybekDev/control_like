import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { ChildCabinets1792800000000 } from '../migrations/1792800000000-ChildCabinets';
import { RealtimeService } from '../realtime/realtime.service';
import {
  ChatObservationPolicy,
  OBSERVERS_CTE,
} from '../chat/chat-observation.policy';
import { ChatDirectoryService } from '../chat/chat-directory.service';
import { ChatAccessService } from '../chat/chat-access.service';
import { ChatObservedService } from '../chat/chat-observed.service';
import { ChatService } from '../chat/chat.service';
import { ChatViewsService } from '../chat/chat-views.service';
import { ChatNotifyService } from '../chat/chat-notify.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ChatMessageAttachment } from '../chat/entities/chat-message-attachment.entity';
import { ChatAttachment } from '../chat/entities/chat-attachment.entity';
import { Task } from '../tasks/task.entity';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { OrgPosition } from '../org/entities/org-position.entity';
import { RolesService } from '../roles/roles.service';
import { Role } from '../roles/entities/role.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { SettingsService } from '../settings/settings.service';
import { AppSetting } from '../settings/entities/app-setting.entity';
import { InstagramService } from '../instagram/instagram.service';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { TokenScopeGuard } from '../auth/guards/token-scope.guard';
import { VALIDATION_PIPE_OPTIONS } from '../common/validation-pipe.options';
import { crossOriginProtection } from '../common/cross-origin-protection';
import { ChatObservedController } from '../chat/chat-observed.controller';
import { ChatController } from '../chat/chat.controller';
import { ChatTasksService } from '../chat/chat-tasks.service';
import { CabinetsController } from './cabinets.controller';
import { AccountsController } from '../accounts/accounts.controller';
import { ChatRoom } from '../chat/entities/chat-room.entity';
import { ChatMessage } from '../chat/entities/chat-message.entity';
import { Cabinet } from './cabinet.entity';
import { ConfigOption } from '../config-options/entities/config-option.entity';
import { CabinetsService } from './cabinets.service';
import {
  writeCabinetAudit,
  LOCK_CABINET_TREE_SQL,
} from './cabinet-access-audit';

jest.setTimeout(60_000);

describe('Child cabinets, persistent audit and observation (PostgreSQL)', () => {
  const schema = `child_cabinets_${process.pid}`;
  const actor = { id: 900, username: 'configuration_admin' };
  let db: DataSource;
  let cabinets: CabinetsService;
  let policy: ChatObservationPolicy;
  let access: ChatAccessService;
  let chat: ChatService;
  let writer: ChatService;
  const recipientPush = jest.fn((payload: { userId: number }) =>
    Promise.resolve(payload.userId),
  );
  let observed: ChatObservedService;
  let accounts: AccountsService;
  let app: INestApplication;
  const secret = 'child-cabinets-test-only-secret';
  const jwt = new JwtService({ secret });

  beforeAll(async () => {
    const database = process.env.TEST_DB_DATABASE ?? 'control_like_test';
    if (!database.endsWith('_test'))
      throw new Error('Only a test database is allowed');
    db = await new DataSource({
      ...dataSourceOptions,
      database,
      schema,
      extra: {
        options: `-c search_path=${schema},public`,
        application_name: schema,
      },
    }).initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public`);
    await db.runMigrations();
    cabinets = new CabinetsService(
      db.getRepository(Cabinet),
      new EventEmitter2(),
    );
    const observerRealtime = new RealtimeService();
    jest.spyOn(observerRealtime, 'toUser').mockImplementation(() => undefined);
    policy = new ChatObservationPolicy(
      new ConfigService({ CHAT_OBSERVATION_ENABLED: 'true' }),
      db,
      observerRealtime,
    );
    access = new ChatAccessService(
      new ChatDirectoryService(db),
      db.getRepository(ChatRoom),
      db.getRepository(ChatMessage),
      db.getRepository(Cabinet),
      policy,
    );
    const directory = new ChatDirectoryService(db);
    const views = new ChatViewsService(
      directory,
      db.getRepository(ChatMessage),
      db.getRepository(ChatMessageAttachment),
      db.getRepository(Task),
    );
    const writerRealtime = new RealtimeService();
    jest
      .spyOn(writerRealtime, 'toCabinets')
      .mockImplementation(() => undefined);
    writer = new ChatService(
      access,
      directory,
      views,
      new ChatNotifyService(
        directory,
        { push: recipientPush } as unknown as NotificationsService,
        db.getRepository(Cabinet),
      ),
      {} as NotificationsService,
      writerRealtime,
      db,
      db.getRepository(ChatMessage),
      db.getRepository(ChatAttachment),
      db.getRepository(ChatMessageAttachment),
      db.getRepository(Cabinet),
    );
    // Пишущие зависимости намеренно без методов: любой неожиданный вызов
    // сломает тест чтения/отказа, а не скроет запись или уведомление.
    chat = new ChatService(
      access,
      directory,
      views,
      {} as ChatNotifyService,
      {} as NotificationsService,
      new RealtimeService(),
      db,
      db.getRepository(ChatMessage),
      db.getRepository(ChatAttachment),
      db.getRepository(ChatMessageAttachment),
      db.getRepository(Cabinet),
    );
    observed = new ChatObservedService(access, chat, db);
    const settings = new SettingsService(db.getRepository(AppSetting));
    const roles = new RolesService(
      db.getRepository(Role),
      db.getRepository(RolePermission),
      db.getRepository(User),
    );
    const users = new UsersService(
      db.getRepository(User),
      db.getRepository(Account),
      roles,
    );
    accounts = new AccountsService(
      db.getRepository(Account),
      db.getRepository(OrgPosition),
      db.getRepository(Cabinet),
      db.getRepository(ConfigOption),
      new InstagramService(settings),
      settings,
      users,
      roles,
      new EventEmitter2(),
    );
    const module = await Test.createTestingModule({
      controllers: [
        ChatObservedController,
        ChatController,
        CabinetsController,
        AccountsController,
      ],
      providers: [
        { provide: ChatObservedService, useValue: observed },
        { provide: ChatService, useValue: writer },
        { provide: ChatTasksService, useValue: {} },
        { provide: CabinetsService, useValue: cabinets },
        { provide: AccountsService, useValue: accounts },
        {
          provide: JwtStrategy,
          useValue: new JwtStrategy(
            new ConfigService({ JWT_SECRET: secret }),
            users,
            roles,
          ),
        },
      ],
    }).compile();
    app = module.createNestApplication();
    const reflector = new Reflector();
    app.use(cookieParser());
    app.use(crossOriginProtection);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe(VALIDATION_PIPE_OPTIONS));
    app.useGlobalGuards(
      new JwtAuthGuard(reflector),
      new PermissionsGuard(reflector),
      new TokenScopeGuard(reflector),
    );
    await app.init();
  });
  beforeEach(async () => {
    recipientPush.mockClear();
    await db.query(
      `TRUNCATE cabinet, "user", cabinet_access_audit RESTART IDENTITY CASCADE`,
    );
    for (let id = 1; id <= 5; id++) {
      await cabinets.create(
        { number: String(id), name: `Cabinet ${id}` },
        actor,
      );
    }
    await cabinets.update(1, { parentId: 2 }, actor);
    await cabinets.update(2, { parentId: 3 }, actor);
    await cabinets.update(3, { parentId: 4 }, actor);
    await cabinets.update(5, { parentId: 4 }, actor);
    for (let id = 1; id <= 5; id++) {
      await db.query(
        `INSERT INTO "user" (username, "passwordHash") VALUES ($1,'not-used')`,
        [`observer_${id}`],
      );
      await db.query(
        // pssiName берётся по умолчанию — Центральный аппарат; ссылка на
        // справочник обязана указывать на то же подразделение.
        `INSERT INTO account (username, phone, "cabinetId", "subdivisionId")
         VALUES ($1,$2,$3,(SELECT id FROM config_option
           WHERE category = 'subdivision' AND value = 'Центральный аппарат'))`,
        [`observer_${id}`, `+99670000000${id}`, id],
      );
    }
  });
  afterAll(async () => {
    if (app) await app.close();
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await db.destroy();
    }
  });

  const room = async (a: number, b: number) => {
    const [r] = await db.query<{ id: number }[]>(
      `INSERT INTO chat_room ("cabinetLowId", "cabinetHighId") VALUES ($1,$2) RETURNING id`,
      [Math.min(a, b), Math.max(a, b)],
    );
    return r.id;
  };
  const user = async (cabinet: number) => {
    const [row] = await db.query<{ id: number }[]>(
      `SELECT id FROM "user" WHERE username=$1`,
      [`observer_${cabinet}`],
    );
    return row.id;
  };
  const message = async (roomId: number, authorId: number, body: string) => {
    const [sequence] = await db.query<{ seq: number }[]>(
      `WITH bumped AS (UPDATE chat_room SET "nextSeq"="nextSeq"+1 WHERE id=$1 RETURNING "nextSeq") SELECT ("nextSeq"-1)::int AS seq FROM bumped`,
      [roomId],
    );
    return db.getRepository(ChatMessage).save(
      db.getRepository(ChatMessage).create({
        roomId,
        authorId,
        authorCabinetId: 1,
        clientId: randomUUID(),
        seq: sequence.seq,
        kind: 'text',
        body,
      }),
    );
  };
  const cookie = async (cabinet: number, miniapp = false) =>
    `access_token=${jwt.sign(
      {
        sub: await user(cabinet),
        username: `observer_${cabinet}`,
        ...(miniapp ? { scope: 'miniapp' } : {}),
      },
      { expiresIn: 60 },
    )}`;

  it('sends only a room identifier to currently authorized active users, ignoring duplicate aliases and former seats', async () => {
    const roomId = await room(1, 5);
    const realtime = new RealtimeService();
    const delivered = jest
      .spyOn(realtime, 'toUser')
      .mockImplementation(() => undefined);
    const livePolicy = new ChatObservationPolicy(
      new ConfigService({ CHAT_OBSERVATION_ENABLED: 'true' }),
      db,
      realtime,
    );
    await livePolicy.changed(roomId);
    for (const call of delivered.mock.calls) {
      expect(call.slice(1)).toEqual(['chat:observed-room', { roomId }]);
    }
    expect(delivered.mock.calls.map((call) => call[0]).sort()).toEqual(
      (await Promise.all([2, 3, 4].map(user))).sort(),
    );
    delivered.mockClear();
    // A stale socket could still be joined to cabinet 2; database membership wins.
    await db.query(
      `UPDATE account SET "cabinetId"=5 WHERE username='observer_2'`,
    );
    await db.query(
      `UPDATE "user" SET "disabledAt"=now() WHERE username='observer_3'`,
    );
    // A second alias pointing at an observer cabinet must not override the
    // canonical account used by ChatDirectoryService for access checks.
    await db.query(`INSERT INTO account (username, "telegramUsername", phone, "cabinetId", "subdivisionId")
      VALUES ('alias_only', 'observer_2', '+996799123456', 4, (SELECT id FROM config_option
        WHERE category = 'subdivision' AND value = 'Центральный аппарат'))`);
    await livePolicy.changed(roomId);
    expect(delivered.mock.calls).toEqual([
      [await user(4), 'chat:observed-room', { roomId }],
    ]);
    delivered.mockClear();
    await cabinets.update(1, { parentId: null }, actor);
    await livePolicy.changed(roomId);
    // Cabinet 4 still legitimately observes its other child, cabinet 5.
    expect(delivered.mock.calls).toEqual([
      [await user(4), 'chat:observed-room', { roomId }],
    ]);
  });

  it('logs an observer invalidation failure without failing an already persisted participant action', async () => {
    const failure = jest
      .spyOn(db, 'transaction')
      .mockRejectedValueOnce(new Error('test invalidation failure'));
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      await expect(policy.changed(1)).resolves.toBeUndefined();
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining('#1'),
        expect.stringContaining('test invalidation failure'),
      );
    } finally {
      failure.mockRestore();
      logged.mockRestore();
    }
  });

  it('keeps original cabinet IDs/values on migration down/up, nullable parent and no audit FK', async () => {
    await db.query(`UPDATE cabinet SET "parentId" = NULL`);
    const original = await db.query<unknown[]>(
      `SELECT id,number,name,"createdAt","updatedAt" FROM cabinet ORDER BY id`,
    );
    const q = db.createQueryRunner();
    await q.connect();
    try {
      const migration = new ChildCabinets1792800000000();
      await migration.down(q);
      await migration.up(q);
      expect(
        await db.query(
          `SELECT id,number,name,"createdAt","updatedAt" FROM cabinet ORDER BY id`,
        ),
      ).toEqual(original);
      expect(await db.query(`SELECT DISTINCT "parentId" FROM cabinet`)).toEqual(
        [{ parentId: null }],
      );
      expect(
        await db.query(
          `SELECT conname FROM pg_constraint WHERE contype='f' AND conrelid=$1::regclass`,
          [`${schema}.cabinet_access_audit`],
        ),
      ).toEqual([]);
    } finally {
      await q.release();
    }
  });
  it('rejects long cycles and self-parent without changing structure or audit', async () => {
    const before = await cabinets.audit();
    await expect(
      cabinets.update(4, { parentId: 1 }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      cabinets.update(1, { parentId: 1 }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await cabinets.audit()).toEqual(before);
  });
  it('serializes competing A→B and B→A updates and audits the single winner', async () => {
    await cabinets.update(5, { parentId: null }, actor);
    const result = await Promise.allSettled([
      cabinets.update(4, { parentId: 5 }, actor),
      cabinets.update(5, { parentId: 4 }, actor),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(result.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });
  it('locks create with parent and delete, rejects parent removal with children', async () => {
    await expect(cabinets.remove(4, actor)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      cabinets.create(
        { number: 'missing', name: 'Missing', parentId: 99 },
        actor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const created = await cabinets.create(
      { number: 'child', name: 'Child', parentId: 1 },
      actor,
    );
    await cabinets.remove(created.id, actor);
    const log = await cabinets.audit();
    expect(log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'parent',
          operation: 'delete',
          oldId: 1,
          newId: null,
          actorId: actor.id,
        }),
      ]),
    );
  });
  it('records membership changes atomically, omits no-ops and rolls back a missing actor', async () => {
    const before = await cabinets.audit();
    await db.transaction(async (manager) => {
      await manager.query(LOCK_CABINET_TREE_SQL);
      await writeCabinetAudit(
        manager,
        actor,
        'membership',
        { id: 1, fullName: 'Employee' },
        1,
        1,
        'update',
      );
    });
    expect(await cabinets.audit()).toEqual(before);
    await expect(
      db.transaction(async (manager) => {
        await manager.query(LOCK_CABINET_TREE_SQL);
        await manager.query(
          `UPDATE account SET "cabinetId"=4 WHERE username='observer_1'`,
        );
        await writeCabinetAudit(
          manager,
          undefined,
          'membership',
          { id: 1 },
          1,
          4,
          'update',
        );
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      await db.query(
        `SELECT "cabinetId" FROM account WHERE username='observer_1'`,
      ),
    ).toEqual([{ cabinetId: 1 }]);
    expect(await cabinets.audit()).toEqual(before);
  });
  it('retains snapshots after the subject, actor and cabinet disappear', async () => {
    const created = await cabinets.create(
      { number: 'temporary', name: 'Old name', parentId: 1 },
      actor,
    );
    await cabinets.update(created.id, { name: 'Renamed' }, actor);
    await cabinets.remove(created.id, actor);
    const audit = await cabinets.audit();
    expect(audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operation: 'create',
          subject: expect.objectContaining({ name: 'Old name' }) as unknown,
          actorLogin: actor.username,
        }),
      ]),
    );
  });
  it('audits actual employee reassignment and keeps a no-op out of the journal', async () => {
    const account = await db
      .getRepository(Account)
      .findOneByOrFail({ username: 'observer_1' });
    await accounts.update(account.id, { cabinetId: 4 }, actor);
    expect(
      await db.query(`SELECT "cabinetId" FROM account WHERE id=$1`, [
        account.id,
      ]),
    ).toEqual([{ cabinetId: 4 }]);
    const audit = await cabinets.audit();
    expect(audit[0]).toMatchObject({
      kind: 'membership',
      actorId: actor.id,
      oldId: 1,
      newId: 4,
    });
    await accounts.update(account.id, { cabinetId: 4 }, actor);
    expect(await cabinets.audit()).toEqual(audit);
    await expect(
      accounts.update(account.id, { cabinetId: 2 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      await db.query(`SELECT "cabinetId" FROM account WHERE id=$1`, [
        account.id,
      ]),
    ).toEqual([{ cabinetId: 4 }]);
  });
  it('does not restore an old cabinet when an avatar save races a transfer', async () => {
    const account = await db
      .getRepository(Account)
      .findOneByOrFail({ username: 'observer_1' });
    await db.query(`CREATE FUNCTION pause_transfer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW."cabinetId" IS DISTINCT FROM OLD."cabinetId" THEN PERFORM pg_advisory_xact_lock(778129999); END IF;
      RETURN NEW; END $$;
      CREATE TRIGGER pause_transfer BEFORE UPDATE ON account FOR EACH ROW EXECUTE FUNCTION pause_transfer()`);
    const blocker = db.createQueryRunner();
    await blocker.connect();
    await blocker.query(`SELECT pg_advisory_lock(778129999)`);
    let transfer: Promise<unknown> | undefined,
      avatar: Promise<unknown> | undefined;
    const waiting = async (event: string) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const [row] = await db.query<{ n: number }[]>(
          `SELECT COUNT(*)::int AS n FROM pg_stat_activity
          WHERE application_name=$1 AND wait_event=$2`,
          [schema, event],
        );
        if (row.n) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`No concurrent query waiting on ${event}`);
    };
    try {
      transfer = accounts.update(account.id, { cabinetId: 4 }, actor);
      await waiting('advisory');
      avatar = accounts.setAvatar(
        account.id,
        Buffer.from('test-avatar'),
        'image/jpeg',
      );
      await waiting('transactionid');
      await blocker.query(`SELECT pg_advisory_unlock(778129999)`);
      await Promise.all([transfer, avatar]);
      expect(
        await db.query(
          `SELECT "cabinetId", "avatarMime" FROM account WHERE id=$1`,
          [account.id],
        ),
      ).toEqual([{ cabinetId: 4, avatarMime: 'image/jpeg' }]);
      expect(
        (await cabinets.audit()).filter(
          (r: { kind?: string }) => r.kind === 'membership',
        ),
      ).toHaveLength(1);
    } finally {
      await blocker.query(`SELECT pg_advisory_unlock(778129999)`);
      await Promise.allSettled([transfer, avatar]);
      await blocker.release();
      await db.query(
        `DROP TRIGGER pause_transfer ON account; DROP FUNCTION pause_transfer()`,
      );
    }
  });
  it('excludes observer 2 from 1↔3 while observer 4 sees it and endpoints remain participants', async () => {
    const id = await room(1, 3);
    expect(await policy.canObserve(2, id)).toBe(false);
    expect(await policy.canObserve(4, id)).toBe(true);
    expect((await policy.observers(id)).map((c) => c.id)).toEqual([4]);
    await expect(access.observedRoom(await user(2), id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect((await access.roomOfCabinet(1, id)).id).toBe(id);
    expect((await access.roomOfCabinet(3, id)).id).toBe(id);
  });
  it('allows the neighboring branch as the other endpoint but grants no blanket sibling access', async () => {
    const id = await room(1, 5);
    expect((await policy.observers(id)).map((c) => c.id)).toEqual([2, 3, 4]);
    expect(await policy.canObserve(2, await room(3, 5))).toBe(false);
  });
  it('agrees with the access predicate for every pair and observer in the four-level tree', async () => {
    const ancestors = new Map([
      [1, [2, 3, 4]],
      [2, [3, 4]],
      [3, [4]],
      [4, []],
      [5, [4]],
    ]);
    for (let a = 1; a <= 5; a++)
      for (let b = a + 1; b <= 5; b++) {
        const id = await room(a, b);
        const expected = [1, 2, 3, 4, 5].filter(
          (v) =>
            v !== a &&
            v !== b &&
            ((ancestors.get(a) ?? []).includes(v) ||
              (ancestors.get(b) ?? []).includes(v)) &&
            !(ancestors.get(v) ?? []).includes(a) &&
            !(ancestors.get(v) ?? []).includes(b),
        );
        expect((await policy.observers(id)).map((c) => c.id)).toEqual(expected);
      }
    expect(
      await db.query(
        `${OBSERVERS_CTE} SELECT "roomId","cabinetId",COUNT(*) FROM observers GROUP BY 1,2 HAVING COUNT(*)>1`,
      ),
    ).toEqual([]);
  });
  it('reads earlier history without read marks/notifications and scopes search and readers to roomId', async () => {
    const id = await room(1, 5),
      hidden = await room(1, 3);
    const m = await message(id, await user(1), 'Historic needle');
    const secret = await message(hidden, await user(1), 'Secret needle');
    const viewer = await user(2);
    const before = await db.query<
      unknown[]
    >(`SELECT (SELECT COUNT(*) FROM chat_read_cursor) AS cursors,
      (SELECT COUNT(*) FROM chat_read_mark) AS marks, (SELECT COUNT(*) FROM notification) AS notifications`);
    expect(
      (await observed.history(viewer, id, {})).messages.map((m) => m.id),
    ).toEqual([m.id]);
    expect(
      (await observed.search(viewer, id, 'needle')).map((m) => m.id),
    ).toEqual([m.id]);
    expect(await observed.readers(viewer, id, m.id)).toEqual([]);
    await expect(
      observed.readers(viewer, id, secret.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      observed.search(viewer, hidden, 'needle'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      await db.query<
        unknown[]
      >(`SELECT (SELECT COUNT(*) FROM chat_read_cursor) AS cursors,
      (SELECT COUNT(*) FROM chat_read_mark) AS marks, (SELECT COUNT(*) FROM notification) AS notifications`),
    ).toEqual(before);
  });
  it('rejects every source in mixed forward before creating target rooms, copies, cursor or notifications', async () => {
    const own = await room(2, 5),
      watched = await room(1, 5);
    const viewer = await user(2);
    const a = await message(own, viewer, 'Own source'),
      b = await message(watched, await user(1), 'Observed source');
    const before = await db.query<
      unknown[]
    >(`SELECT (SELECT COUNT(*) FROM chat_room) AS rooms,
      (SELECT COUNT(*) FROM chat_message) AS messages, (SELECT COUNT(*) FROM notification) AS notifications,
      (SELECT COUNT(*) FROM chat_read_cursor) AS cursors`);
    for (const ids of [
      [a.id, b.id],
      [b.id, a.id],
      [a.id, a.id, b.id],
    ]) {
      await expect(
        chat.forward(viewer, { messageIds: ids, peerCabinetIds: [1, 3] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(
      await db.query<
        unknown[]
      >(`SELECT (SELECT COUNT(*) FROM chat_room) AS rooms,
      (SELECT COUNT(*) FROM chat_message) AS messages, (SELECT COUNT(*) FROM notification) AS notifications,
      (SELECT COUNT(*) FROM chat_read_cursor) AS cursors`),
    ).toEqual(before);
    await expect(
      chat.edit(viewer, b.id, { body: 'Overwrite' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(chat.remove(viewer, b.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it('paginates unique observed rooms by precise activity and ID, filters before limit and rechecks revocation', async () => {
    for (let i = 0; i < 32; i++) {
      const peer = await cabinets.create(
        { number: `peer-${i}`, name: `Peer ${i}` },
        actor,
      );
      const id = await room(1, peer.id);
      await db.query(
        `UPDATE chat_room SET "lastMessageAt" = $2::timestamptz WHERE id=$1`,
        [id, i < 30 ? '2026-10-23T10:11:12.123456Z' : null],
      );
    }
    const viewer = await user(2);
    const first = await observed.rooms(viewer);
    expect(first.rooms).toHaveLength(25);
    expect(first.nextCursor).not.toBeNull();
    const second = await observed.rooms(viewer, first.nextCursor!);
    expect(second.rooms).toHaveLength(7);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.rooms, ...second.rooms].map((r) => r.roomId);
    expect(new Set(ids).size).toBe(32);
    expect(ids).toEqual(
      [...ids.slice(0, 30)]
        .sort((a, b) => b - a)
        .concat(ids.slice(30).sort((a, b) => b - a)),
    );
    await expect(observed.rooms(viewer, 'malformed')).rejects.toThrow('курсор');
    await cabinets.update(1, { parentId: null }, actor);
    expect((await observed.rooms(viewer, first.nextCursor!)).rooms).toEqual([]);
  });
  it('revokes inherited access on detach, transfer, disabled login and missing cabinet', async () => {
    const id = await room(1, 5),
      viewer = await user(2);
    expect((await access.observedRoom(viewer, id)).id).toBe(id);
    await cabinets.update(1, { parentId: null }, actor);
    await expect(access.observedRoom(viewer, id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await cabinets.update(1, { parentId: 2 }, actor);
    await db.query(
      `UPDATE account SET "cabinetId"=5 WHERE username='observer_2'`,
    );
    // Endpoint 5 has direct access; transfer to an unrelated cabinet to revoke both.
    const unrelated = await cabinets.create(
      { number: 'unrelated', name: 'Unrelated' },
      actor,
    );
    await db.query(
      `UPDATE account SET "cabinetId"=$1 WHERE username='observer_2'`,
      [unrelated.id],
    );
    await expect(access.observedRoom(viewer, id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await db.query(
      `UPDATE account SET "cabinetId"=NULL WHERE username='observer_2'`,
    );
    await expect(access.observedRoom(viewer, id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await db.query(`UPDATE "user" SET "disabledAt"=now() WHERE id=$1`, [
      viewer,
    ]);
    await expect(access.observedRoom(viewer, id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it.each([undefined, 'false'])(
    'defaults observation OFF for %s without changing participant access',
    async (value) => {
      const off = new ChatObservationPolicy(
        new ConfigService({ CHAT_OBSERVATION_ENABLED: value }),
        db,
        new RealtimeService(),
      );
      const id = await room(1, 5);
      expect(off.enabled).toBe(false);
      expect(await off.canObserve(2, id)).toBe(false);
      expect(await off.observers(id)).toEqual([]);
      expect((await access.roomOfCabinet(1, id)).id).toBe(id);
    },
  );
  it('rejects a malformed server flag instead of treating a string as truthy', () => {
    expect(
      () =>
        new ChatObservationPolicy(
          new ConfigService({ CHAT_OBSERVATION_ENABLED: 'yes' }),
          db,
          new RealtimeService(),
        ),
    ).toThrow('true or false');
  });

  it('lets the parent author send/reply/edit/delete through both session scopes, preserving identities and participant read state', async () => {
    const id = await room(1, 5);
    const original = await message(id, await user(1), 'Child history');
    const authorId = await user(2);
    const readBefore = await db.query<unknown[]>(
      `SELECT (SELECT count(*) FROM chat_read_cursor) AS cursors, (SELECT count(*) FROM chat_read_mark) AS marks`,
    );
    for (const mini of [false, true]) {
      const auth = await cookie(2, mini);
      const clientId = randomUUID();
      const sent = await request(app.getHttpServer() as Server)
        .post(`/api/chat/observed-rooms/${id}/messages`)
        .set('Cookie', auth)
        .send({ clientId, body: 'Parent answer', replyToId: original.id })
        .expect(201);
      const body = sent.body as {
        id: number;
        authorCabinetId: number;
        author: { userId: number };
        replyTo: { id: number };
      };
      expect(body.authorCabinetId).toBe(2);
      expect(body.author.userId).toBe(authorId);
      expect(body.replyTo.id).toBe(original.id);
      const repeated = await request(app.getHttpServer() as Server)
        .post(`/api/chat/observed-rooms/${id}/messages`)
        .set('Cookie', auth)
        .send({ clientId, body: 'Retry ignored', replyToId: original.id })
        .expect(201);
      expect((repeated.body as { id: number }).id).toBe(body.id);
      await request(app.getHttpServer() as Server)
        .patch(`/api/chat/observed-rooms/${id}/messages/${original.id}`)
        .set('Cookie', auth)
        .send({ body: 'Cannot overwrite child' })
        .expect(403);
      await request(app.getHttpServer() as Server)
        .delete(`/api/chat/observed-rooms/${id}/messages/${original.id}`)
        .set('Cookie', auth)
        .expect(403);
      await request(app.getHttpServer() as Server)
        .patch(`/api/chat/observed-rooms/${id}/messages/${body.id}`)
        .set('Cookie', auth)
        .send({ body: 'Edited by parent' })
        .expect(200);
      expect(
        (await db.getRepository(ChatMessage).findOneByOrFail({ id: body.id }))
          .body,
      ).toBe('Edited by parent');
      await request(app.getHttpServer() as Server)
        .delete(`/api/chat/observed-rooms/${id}/messages/${body.id}`)
        .set('Cookie', auth)
        .expect(204);
      expect(
        (await db.getRepository(ChatMessage).findOneByOrFail({ id: body.id }))
          .deletedAt,
      ).not.toBeNull();
    }
    expect(
      await db.query(
        `SELECT (SELECT count(*) FROM chat_read_cursor) AS cursors, (SELECT count(*) FROM chat_read_mark) AS marks`,
      ),
    ).toEqual(readBefore);
    for (
      let attempt = 0;
      recipientPush.mock.calls.length < 4 && attempt < 100;
      attempt++
    )
      await new Promise((resolve) => setTimeout(resolve, 10));
    const expected = await Promise.all([1, 5].map(user));
    expect(recipientPush.mock.calls).toHaveLength(4);
    expect(
      recipientPush.mock.calls.map((call) => call[0].userId).sort(),
    ).toEqual([...expected, ...expected].sort());
  });

  it('binds only the parent own upload and rejects ancestor-private, cross-room replies and removed access', async () => {
    const id = await room(1, 5),
      hidden = await room(1, 3);
    const authorId = await user(2),
      foreignId = await user(1);
    const upload = await db.getRepository(ChatAttachment).save({
      id: randomUUID(),
      uploaderId: authorId,
      kind: 'file',
      status: 'processing',
      fileId: null,
      sourceSha256: null,
      s3UploadId: null,
      mime: 'text/plain',
      size: 3,
      originalName: 'parent-file.txt',
      partSize: 10,
      partCount: 1,
      failureReason: null,
      boundAt: null,
    });
    const sent = await writer.sendObserved(authorId, id, {
      clientId: randomUUID(),
      attachmentIds: [upload.id],
      body: 'Parent attachment',
    });
    expect(
      await db
        .getRepository(ChatMessageAttachment)
        .findOneBy({ messageId: sent.id, attachmentId: upload.id }),
    ).not.toBeNull();
    expect(
      (
        await db
          .getRepository(ChatAttachment)
          .findOneByOrFail({ id: upload.id })
      ).boundAt,
    ).not.toBeNull();
    const privateMessage = await message(hidden, foreignId, 'Private ancestor');
    await expect(
      writer.sendObserved(authorId, hidden, {
        clientId: randomUUID(),
        body: 'Denied',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      writer.sendObserved(authorId, id, {
        clientId: randomUUID(),
        body: 'Wrong reply',
        replyToId: privateMessage.id,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      writer.edit(authorId, sent.id, { body: 'Wrong room' }, hidden),
    ).rejects.toBeInstanceOf(NotFoundException);
    await cabinets.update(1, { parentId: null }, actor);
    await expect(
      writer.sendObserved(authorId, id, {
        clientId: randomUUID(),
        body: 'Revoked',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      writer.edit(authorId, sent.id, { body: 'Revoked' }, id),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(writer.remove(authorId, sent.id, id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('forwards in both directions with parent identity and rejects mixed source IDs and denied targets atomically', async () => {
    const watched = await room(1, 5),
      own = await room(2, 5),
      hidden = await room(1, 3);
    const authorId = await user(2);
    const a = await message(watched, await user(1), 'Child source');
    const b = await message(own, authorId, 'Own source');
    await writer.forward(
      authorId,
      { messageIds: [a.id], peerCabinetIds: [3], comment: 'Parent comment' },
      watched,
    );
    const ownCopy = await db
      .getRepository(ChatMessage)
      .findOneByOrFail({ forwardedFromId: a.id });
    expect(ownCopy.authorId).toBe(authorId);
    expect(ownCopy.authorCabinetId).toBe(2);
    await writer.forward(authorId, {
      messageIds: [b.id],
      peerCabinetIds: [],
      observedRoomIds: [watched],
    });
    expect(
      await db
        .getRepository(ChatMessage)
        .findOneBy({ roomId: watched, forwardedFromId: b.id }),
    ).not.toBeNull();
    const before = await db.query<unknown[]>(
      `SELECT (SELECT count(*) FROM chat_message) AS messages, (SELECT count(*) FROM chat_room) AS rooms`,
    );
    await expect(
      writer.forward(
        authorId,
        { messageIds: [a.id, b.id], peerCabinetIds: [4] },
        watched,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      writer.forward(authorId, {
        messageIds: [b.id],
        peerCabinetIds: [4],
        observedRoomIds: [hidden],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      await db.query(
        `SELECT (SELECT count(*) FROM chat_message) AS messages, (SELECT count(*) FROM chat_room) AS rooms`,
      ),
    ).toEqual(before);
  });

  it('waits for a winning hierarchy revocation and checks fresh rights before writing', async () => {
    const id = await room(1, 5),
      authorId = await user(2);
    const blocker = db.createQueryRunner();
    await blocker.connect();
    await blocker.startTransaction();
    let pending: Promise<unknown> | undefined;
    try {
      await blocker.query(LOCK_CABINET_TREE_SQL);
      await blocker.query(`UPDATE cabinet SET "parentId"=NULL WHERE id=1`);
      pending = writer.sendObserved(authorId, id, {
        clientId: randomUUID(),
        body: 'Must not pass',
      });
      // Install rejection handling before releasing the lock.
      const rejected =
        expect(pending).rejects.toBeInstanceOf(NotFoundException);
      let waiting = false;
      for (let i = 0; i < 100; i++) {
        const [row] = await db.query<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event='advisory'`,
          [schema],
        );
        if (row.n > 0) {
          waiting = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
      await blocker.commitTransaction();
      await rejected;
      expect(await db.getRepository(ChatMessage).count()).toBe(0);
    } finally {
      if (blocker.isTransactionActive) await blocker.rollbackTransaction();
      await Promise.allSettled([pending]);
      await blocker.release();
    }
  });

  it('uses one connection for inherited authorization and writes without nested pool starvation', async () => {
    const id = await room(1, 5),
      authorId = await user(2);
    const source = await message(id, await user(1), 'Single connection source');
    const single = await new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
      schema,
      extra: {
        max: 1,
        connectionTimeoutMillis: 1000,
        options: `-c search_path=${schema},public`,
      },
    }).initialize();
    try {
      const realtime = new RealtimeService();
      jest.spyOn(realtime, 'toCabinets').mockImplementation(() => undefined);
      jest.spyOn(realtime, 'toUser').mockImplementation(() => undefined);
      const directory = new ChatDirectoryService(single);
      const policy = new ChatObservationPolicy(
        new ConfigService({ CHAT_OBSERVATION_ENABLED: 'true' }),
        single,
        realtime,
      );
      const access = new ChatAccessService(
        directory,
        single.getRepository(ChatRoom),
        single.getRepository(ChatMessage),
        single.getRepository(Cabinet),
        policy,
      );
      const service = new ChatService(
        access,
        directory,
        new ChatViewsService(
          directory,
          single.getRepository(ChatMessage),
          single.getRepository(ChatMessageAttachment),
          single.getRepository(Task),
        ),
        { messagePosted: () => Promise.resolve() } as ChatNotifyService,
        {} as NotificationsService,
        realtime,
        single,
        single.getRepository(ChatMessage),
        single.getRepository(ChatAttachment),
        single.getRepository(ChatMessageAttachment),
        single.getRepository(Cabinet),
      );
      const sent = await service.sendObserved(authorId, id, {
        clientId: randomUUID(),
        body: 'Single connection reply',
        replyToId: source.id,
      });
      await service.edit(
        authorId,
        sent.id,
        { body: 'Single connection edit' },
        id,
      );
      await service.forward(
        authorId,
        { messageIds: [source.id], peerCabinetIds: [5] },
        id,
      );
      await service.remove(authorId, sent.id, id);
      expect(
        (
          await single
            .getRepository(ChatMessage)
            .findOneByOrFail({ id: sent.id })
        ).deletedAt,
      ).not.toBeNull();
    } finally {
      await single.destroy();
    }
  });

  it('serves the read routes through real JWT/cookie/scope guards and keeps legacy mutation endpoints participant-only', async () => {
    const id = await room(1, 5),
      hidden = await room(1, 3);
    const m = await message(id, await user(1), 'HTTP historic message');
    const auth = await cookie(2),
      mini = await cookie(2, true);
    await request(app.getHttpServer() as Server)
      .get(`/api/chat/observed-rooms/${id}/messages`)
      .expect(401);
    for (const c of [auth, mini]) {
      const directory = await request(app.getHttpServer() as Server)
        .get('/api/cabinets')
        .set('Cookie', c)
        .expect(200);
      expect(directory.body as unknown).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 2, number: '2' }),
        ]),
      );
      for (const path of [
        '',
        `/${id}`,
        `/${id}/messages`,
        `/${id}/search?q=historic`,
        `/${id}/media?section=media`,
        `/${id}/tasks`,
        `/${id}/members`,
        `/${id}/messages/${m.id}/readers`,
      ]) {
        await request(app.getHttpServer() as Server)
          .get(`/api/chat/observed-rooms${path}`)
          .set('Cookie', c)
          .expect(200)
          .expect('Cache-Control', 'private, no-store');
      }
      await request(app.getHttpServer() as Server)
        .get(`/api/chat/observed-rooms/${hidden}/messages`)
        .set('Cookie', c)
        .expect(404);
      await request(app.getHttpServer() as Server)
        .post(`/api/chat/observed-rooms/${id}/messages`)
        .set('Cookie', c)
        .send({ body: 'write' })
        .expect(400);
      await request(app.getHttpServer() as Server)
        .patch(`/api/chat/messages/${m.id}`)
        .set('Cookie', c)
        .send({ body: 'write' })
        .expect(403);
      await request(app.getHttpServer() as Server)
        .delete(`/api/chat/messages/${m.id}`)
        .set('Cookie', c)
        .expect(403);
      await request(app.getHttpServer() as Server)
        .get('/api/cabinets/audit')
        .set('Cookie', c)
        .expect(403);
    }
    await request(app.getHttpServer() as Server)
      .patch('/api/accounts/me')
      .set('Cookie', auth)
      .send({ cabinetId: 4 })
      .expect(400);
    await db.query(
      `UPDATE "user" SET "disabledAt"=now() WHERE username='observer_2'`,
    );
    await request(app.getHttpServer() as Server)
      .get(`/api/chat/observed-rooms/${id}`)
      .set('Cookie', auth)
      .expect(401);
  });
  it('requires existing management rights and records the HTTP actor for transfers and hierarchy changes', async () => {
    const auth = await cookie(2);
    const account = await db
      .getRepository(Account)
      .findOneByOrFail({ username: 'observer_1' });
    await request(app.getHttpServer() as Server)
      .patch(`/api/cabinets/1`)
      .set('Cookie', auth)
      .send({ parentId: null })
      .expect(403);
    await request(app.getHttpServer() as Server)
      .patch(`/api/accounts/${account.id}`)
      .set('Cookie', auth)
      .send({ cabinetId: 4 })
      .expect(403);
    await db.query(
      `UPDATE "user" SET role='admin' WHERE username='observer_2'`,
    );
    await request(app.getHttpServer() as Server)
      .patch(`/api/cabinets/1`)
      .set('Cookie', auth)
      .send({ parentId: null, actorId: 999 })
      .expect(400);
    await request(app.getHttpServer() as Server)
      .patch(`/api/cabinets/1`)
      .set('Cookie', auth)
      .send({ parentId: null })
      .expect(200);
    await request(app.getHttpServer() as Server)
      .patch(`/api/accounts/${account.id}`)
      .set('Cookie', auth)
      .send({ cabinetId: 4 })
      .expect(200);
    const audit = await request(app.getHttpServer() as Server)
      .get('/api/cabinets/audit')
      .set('Cookie', auth)
      .expect(200);
    expect(audit.body as unknown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'parent',
          actorId: await user(2),
          actorLogin: 'observer_2',
          oldId: 2,
          newId: null,
        }),
        expect.objectContaining({
          kind: 'membership',
          actorId: await user(2),
          actorLogin: 'observer_2',
          oldId: 1,
          newId: 4,
        }),
      ]),
    );
    await request(app.getHttpServer() as Server)
      .get('/api/cabinets/audit')
      .set('Cookie', await cookie(2, true))
      .expect(403);
    for (const method of ['post', 'patch', 'delete'] as const) {
      await request(app.getHttpServer() as Server)
        [method](method === 'post' ? '/api/cabinets' : '/api/cabinets/1')
        .set('Cookie', await cookie(2, true))
        .send(method === 'delete' ? undefined : { name: 'Forbidden' })
        .expect(403);
    }
  });
});
