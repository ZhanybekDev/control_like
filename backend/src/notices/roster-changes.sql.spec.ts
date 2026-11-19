import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { randomBytes, randomInt } from 'node:crypto';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { dataSourceOptions } from '../config/typeorm.config';
import type { StorageService, StoredObject } from '../storage/storage.service';
import { User } from '../users/entities/user.entity';
import { RosterChangesDto } from './dto/roster-changes.dto';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { NoticesService } from './notices.service';
import {
  RosterChangesService,
  type StoredRosterChanges,
} from './roster-changes.service';

/**
 * Правки к сверке состава ПССИ против настоящего PostgreSQL; хранилище —
 * в памяти: кто может прислать, что ложится в JSON, что видит админ.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';

/** Хранилище в памяти: те же ключи и байты, что ушли бы в MinIO. */
class MemoryStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  putBuffer(key: string, body: Buffer, contentType: string): Promise<void> {
    this.objects.set(key, { body, contentType });
    return Promise.resolve();
  }

  get(key: string): Promise<StoredObject> {
    const object = this.objects.get(key);
    if (object === undefined)
      throw new NotFoundException('Файл не найден в хранилище');
    return Promise.resolve({
      body: Readable.from(object.body),
      contentLength: object.body.length,
      contentRange: null,
      etag: null,
    });
  }
}

describe('RosterChangesService (PostgreSQL)', () => {
  let db: DataSource;
  let notices: NoticesService;
  let changes: RosterChangesService;
  let storage: MemoryStorage;
  const suffix = randomBytes(4).toString('hex');
  const judge = `rc_judge_${suffix}`;
  const pssi = `rc_pssi_${suffix}`;
  const accounts: number[] = [];
  const users: number[] = [];
  const created: number[] = [];

  const card = async (fullName: string, withLogin: boolean) => {
    const login = `rc_${randomBytes(4).toString('hex')}`;
    const { identifiers } = await db.getRepository(Account).insert({
      username: login,
      fullName,
      position: judge,
      pssiName: pssi,
      phone: `+996${randomInt(100000000, 999999999)}`,
      isActive: true,
    });
    const accountId = Number(identifiers[0].id);
    accounts.push(accountId);
    if (!withLogin) return { accountId, session: null };
    const user = await db
      .getRepository(User)
      .save({ username: login, passwordHash: 'x', role: 'user' });
    users.push(user.id);
    return {
      accountId,
      session: { id: user.id, username: login } as AuthenticatedUser,
    };
  };

  beforeAll(async () => {
    if (!TEST_DATABASE.includes('test')) {
      throw new Error('Нужна тестовая база (имя содержит «test»)');
    }
    db = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    await db.initialize();
    await db.runMigrations();
    notices = new NoticesService(
      db.getRepository(MandatoryNotice),
      db.getRepository(MandatoryNoticeAck),
    );
    storage = new MemoryStorage();
    changes = new RosterChangesService(
      db.getRepository(MandatoryNotice),
      notices,
      storage as unknown as StorageService,
    );
    await db.query(
      `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
      [judge],
    );
  });

  afterAll(async () => {
    await db.getRepository(MandatoryNotice).delete({ id: In(created) });
    await db.getRepository(Account).delete({ id: In(accounts) });
    await db.getRepository(User).delete({ id: In(users) });
    await db.query(
      `DELETE FROM "config_option" WHERE "category" = 'position' AND "value" = $1`,
      [judge],
    );
    await db.destroy();
  });

  it('should_store_the_changes_as_json_and_hand_the_latest_to_the_admin', async () => {
    const senior = await card('Улуков Улан', true);
    const fired = await card('Асанова Айгуль', false);
    const notice = await notices.create(
      {
        title: 'Проверьте список',
        body: 'Сверьте состав',
        linkUrl: 'https://wa.me/996551356350',
        positions: [judge],
        pssiRoster: true,
      },
      senior.session!,
    );
    created.push(notice.id);

    await changes.save(notice.id, senior.session!, {
      removed: [],
      seconded: [],
      added: [],
    });
    await changes.save(notice.id, senior.session!, {
      removed: [fired.accountId],
      seconded: [{ accountId: senior.accountId, pssiName: 'Ысык-Ата' }],
      added: [{ fullName: ' Новиков Нурбек ', position: judge, phone: null }],
    });

    const { recipients } = await notices.detail(notice.id);
    expect(
      recipients.find((r) => r.accountId === senior.accountId)?.rosterChangesAt,
    ).toBeInstanceOf(Date);

    const { object, fileName } = await changes.latest(
      notice.id,
      senior.accountId,
    );
    expect(fileName).toMatch(
      new RegExp(`^${pssi} Улуков Улан \\d{4}-\\d{2}-\\d{2}\\.json$`),
    );
    const stored = JSON.parse(await text(object.body)) as StoredRosterChanges;
    expect(stored).toMatchObject({
      version: 1,
      noticeId: notice.id,
      sender: { accountId: senior.accountId, pssiName: pssi },
      removed: [{ accountId: fired.accountId, fullName: 'Асанова Айгуль' }],
      seconded: [
        {
          person: { accountId: senior.accountId },
          site: null,
          pssiName: 'Ысык-Ата',
        },
      ],
      added: [{ fullName: 'Новиков Нурбек', position: judge, phone: null }],
    });
    expect(stored.roster.map((r) => r.accountId).sort()).toEqual(
      [senior.accountId, fired.accountId].sort(),
    );
    const [key] = [...storage.objects.keys()].filter((k) =>
      k.startsWith(`notices/${notice.id}/roster/${senior.accountId}/`),
    );
    expect(key).toMatch(/\.json$/);
    expect(storage.objects.get(key)?.contentType).toBe(
      'application/json; charset=utf-8',
    );
  });

  it('should_refuse_people_outside_the_roster_and_notices_without_a_check', async () => {
    const senior = await card('Тологонов Тилек', true);
    const roster = await notices.create(
      {
        title: 'Проверьте список',
        body: 'Сверьте состав',
        linkUrl: 'https://wa.me/996551356350',
        positions: [judge],
        pssiRoster: true,
      },
      senior.session!,
    );
    const plain = await notices.create(
      { title: 'Прочитать приказ', body: 'До пятницы', positions: [judge] },
      senior.session!,
    );
    created.push(roster.id, plain.id);

    await expect(
      changes.save(roster.id, senior.session!, {
        removed: [Number.MAX_SAFE_INTEGER],
        seconded: [],
        added: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      changes.save(plain.id, senior.session!, {
        removed: [],
        seconded: [],
        added: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await notices.ack(roster.id, senior.session!, 'confirmed');
    await expect(
      changes.save(roster.id, senior.session!, {
        removed: [],
        seconded: [],
        added: [],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      changes.latest(plain.id, senior.accountId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should_validate_the_payload_shape', async () => {
    const errorsOf = (payload: unknown) =>
      validate(plainToInstance(RosterChangesDto, payload));
    expect(
      await errorsOf({
        removed: [1],
        seconded: [{ accountId: 2, pssiName: 'Ысык-Ата' }],
        added: [
          {
            fullName: 'Новиков',
            position: 'Сот аткаруучу',
            phone: '+996555123456',
          },
        ],
      }),
    ).toEqual([]);
    const bad = await errorsOf({
      removed: ['1'],
      seconded: [{ accountId: 0, pssiName: '' }],
      added: [{ fullName: '', position: 'x', phone: '0555123456' }],
    });
    expect(bad.map((error) => error.property).sort()).toEqual([
      'added',
      'removed',
      'seconded',
    ]);
  });
});
