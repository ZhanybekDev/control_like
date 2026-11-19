import {
  ConflictException,
  UnprocessableEntityException,
  type HttpException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, In, SelectQueryBuilder } from 'typeorm';
import type { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { dataSourceOptions } from '../config/typeorm.config';
import { SubdivisionRegion } from '../config-options/entities/subdivision-region.entity';
import { DailyReport } from '../kpd/entities/daily-report.entity';
import { KpdService } from '../kpd/kpd.service';
import type { RolesService } from '../roles/roles.service';
import type { StorageService } from '../storage/storage.service';
import { VideoCase } from './entities/video-case.entity';
import { VideoReport } from './entities/video-report.entity';
import { AccountRemovalSubscriber } from './account-removal.subscriber';
import { VideoReportsService } from './video-reports.service';
import type { ReportVideoTranscoder } from './video-transcode';

/**
 * Видеоотчёты против настоящего PostgreSQL: транзакция записи, блокировка
 * сотрудника, уникальность сессии, проекция в КПД и запрет правки дня с
 * видео. ffmpeg и MinIO подменены — их проверяют `video-transcode.spec.ts`
 * и `video-reports.service.spec.ts`.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE). Область — «Чуйская
 * область»: она есть в миграциях `main` («Бишкек» — только в копии прода).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';
const REGION = 'Чуйская область';
// 02:00 по Бишкеку 18 ноября — в UTC это ещё 17-е: день выезда считается в
// зоне приложения.
const NOW = new Date('2026-11-17T20:00:00Z');
const DAY = '2026-11-18';
// 03:00 того же дня и 02:00 следующего — для порядка и границы дня на карте.
const LATER_SAME_DAY = new Date('2026-11-17T21:00:00Z');
const NEXT_DAY = new Date('2026-11-18T20:00:00Z');
const POSITION = { latitude: 42.87, longitude: 74.59, accuracyM: 12.6 };
const LONG_TEXT = 'Утром принял двенадцать заявлений и разобрал почту';

const codeOf = (error: unknown): unknown =>
  ((error as HttpException).getResponse() as { code?: string }).code;

describe('VideoReportsService (PostgreSQL)', () => {
  let db: DataSource;
  let service: VideoReportsService;
  let kpd: KpdService;
  let subscriber: AccountRemovalSubscriber;
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  const accounts: number[] = [];
  const caseNumbers: string[] = [];
  const storage = {
    putFile: jest.fn().mockResolvedValue(undefined),
    deleteMany: jest.fn().mockResolvedValue(undefined),
  };
  const transcoder = {
    make: async (_input: string, _overlay: unknown, dir: string) => {
      const path = join(dir, 'report.mp4');
      const posterPath = join(dir, 'poster.jpg');
      await writeFile(path, 'mp4');
      await writeFile(posterPath, 'jpg');
      return { path, posterPath, durationMs: 3000, sizeBytes: 3 };
    },
  };

  const caseNumber = (base: string): string => {
    const value = `SQL-${base.toUpperCase()}-${suffix}`;
    caseNumbers.push(value);
    return value;
  };

  const bailiff = async (pssiName = `ПССИ ${suffix}`): Promise<Account> => {
    const repository = db.getRepository(Account);
    const { identifiers } = await repository.insert({
      username: `vr_${randomBytes(4).toString('hex')}`,
      fullName: `Судисполнитель ${suffix}`,
      position: 'Сот аткаруучу',
      phone: `+996${randomInt(100000000, 999999999)}`,
      pssiName,
      isActive: true,
    });
    const id = Number(identifiers[0].id);
    accounts.push(id);
    return repository.findOneByOrFail({ id });
  };

  const submit = async (
    account: Account,
    number: string,
    street = 'ул. Ленина 5',
    now = NOW,
  ) => {
    const session = await service.startSession(account, number, now);
    return service.submit(
      account,
      session.token,
      { region: REGION, locality: 'Аламедин', street, ...POSITION },
      { buffer: Buffer.from('webm'), mimetype: 'video/webm', size: 4 },
      now,
    );
  };

  const kpdText = async (accountId: number): Promise<string | null> =>
    (
      await db
        .getRepository(DailyReport)
        .findOneBy({ accountId, workDate: DAY })
    )?.report ?? null;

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
    kpd = new KpdService(
      db.getRepository(DailyReport),
      db.getRepository(Account),
      {} as AccountsService,
      {} as RolesService,
    );
    service = new VideoReportsService(
      db.getRepository(VideoReport),
      db.getRepository(VideoCase),
      db.getRepository(SubdivisionRegion),
      db,
      storage as unknown as StorageService,
      kpd,
      transcoder as unknown as ReportVideoTranscoder,
      { getOrThrow: () => 'sql-spec-secret' } as unknown as ConfigService,
    );
    subscriber = new AccountRemovalSubscriber(
      db,
      storage as unknown as StorageService,
    );
  });

  afterAll(async () => {
    db.subscribers.splice(db.subscribers.indexOf(subscriber), 1);
    await db.getRepository(Account).delete({ id: In(accounts) });
    await db.getRepository(VideoCase).delete({ number: In(caseNumbers) });
    await db.destroy();
  });

  beforeEach(() => {
    storage.putFile.mockClear();
    storage.deleteMany.mockClear();
  });

  it('should_record_the_trip_and_project_it_into_the_day_kpd', async () => {
    const account = await bailiff();
    const number = caseNumber('one');

    const view = await submit(account, number.toLowerCase());

    expect(view.workDate).toBe(DAY);
    expect(view.caseNumber).toBe(number);
    expect(view.startedAt).toBe(NOW.toISOString());
    expect(view).toMatchObject({
      latitude: POSITION.latitude,
      longitude: POSITION.longitude,
      accuracyM: 13,
    });
    expect(await kpdText(account.id)).toBe(
      `Видеоотчёт о выездах: 1 из 5\n02:00 — дело №${number}, ${REGION}, Аламедин, ул. Ленина 5`,
    );
    const day = await service.ownDay(account.id, DAY);
    expect(day.reports.map((report) => report.id)).toEqual([view.id]);
  });

  // Ruling C23: закрытие после старта загрузку не останавливает, а дело
  // остаётся закрытым.
  it('should_accept_a_video_whose_case_was_closed_after_the_session_started', async () => {
    const account = await bailiff();
    const number = caseNumber('closed-later');
    await submit(account, number);
    const videoCase = await db
      .getRepository(VideoCase)
      .findOneByOrFail({ number });
    const session = await service.startSession(account, number, NOW);
    const closed = await service.setCaseClosed(videoCase.id, true, 'boss', NOW);

    const view = await service.submit(
      account,
      session.token,
      {
        region: REGION,
        locality: 'Аламедин',
        street: 'ул. Мира 1',
        ...POSITION,
      },
      { buffer: Buffer.from('webm'), mimetype: 'video/webm', size: 4 },
      NOW,
    );

    expect(view.caseClosedAt).toBe(closed.closedAt);
    const after = await db.getRepository(VideoCase).findOneByOrFail({ number });
    expect(after.closedAt?.toISOString()).toBe(closed.closedAt);
    await expect(
      service.startSession(account, number, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should_refuse_a_second_upload_under_the_same_session', async () => {
    const account = await bailiff();
    const session = await service.startSession(
      account,
      caseNumber('reuse'),
      NOW,
    );
    const upload = () =>
      service.submit(
        account,
        session.token,
        {
          region: REGION,
          locality: 'Аламедин',
          street: 'ул. Ленина 5',
          ...POSITION,
        },
        { buffer: Buffer.from('webm'), mimetype: 'video/webm', size: 4 },
        NOW,
      );
    await upload();

    const error: unknown = await upload().catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('SESSION_USED');
  });

  // Обе загрузки проходят быструю проверку; вторую ловит уникальный индекс, и
  // её объекты убираются из хранилища.
  it('should_let_only_one_of_two_parallel_uploads_of_a_session_through', async () => {
    const account = await bailiff();
    const session = await service.startSession(
      account,
      caseNumber('race'),
      NOW,
    );
    const upload = () =>
      service.submit(
        account,
        session.token,
        {
          region: REGION,
          locality: 'Аламедин',
          street: 'ул. Ленина 5',
          ...POSITION,
        },
        { buffer: Buffer.from('webm'), mimetype: 'video/webm', size: 4 },
        NOW,
      );

    const results = await Promise.allSettled([upload(), upload()]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((r) => r.status === 'rejected');
    expect(codeOf(rejected.reason)).toBe('SESSION_USED');
    expect(
      await db.getRepository(VideoReport).countBy({ accountId: account.id }),
    ).toBe(1);
  });

  // Блокировка строки сотрудника: без неё каждая транзакция посчитала бы
  // сводку без соседа, и последняя записанная потеряла бы чужое видео.
  it('should_keep_both_parallel_videos_of_one_employee_in_the_summary', async () => {
    const account = await bailiff();
    const first = caseNumber('par-a');
    const second = caseNumber('par-b');

    await Promise.all([submit(account, first), submit(account, second)]);

    const text = await kpdText(account.id);
    expect(text).toMatch(/^Видеоотчёт о выездах: 2 из 5\n/);
    expect(text).toContain(`дело №${first}`);
    expect(text).toContain(`дело №${second}`);
  });

  it('should_keep_a_text_kpd_written_before_the_first_video_under_the_summary', async () => {
    const account = await bailiff();
    await db.getRepository(DailyReport).insert({
      accountId: account.id,
      workDate: DAY,
      report: LONG_TEXT,
      reportFormat: 'text',
    });

    await submit(account, caseNumber('trans-a'));
    await submit(account, caseNumber('trans-b'));

    const text = await kpdText(account.id);
    expect(text).toMatch(/^Видеоотчёт о выездах: 2 из 5\n/);
    expect(text).toMatch(
      new RegExp(`\\n\\nРанее написанный КПД:\\n${LONG_TEXT}$`),
    );
  });

  it('should_refuse_admin_edits_of_a_day_with_video_and_allow_days_without', async () => {
    const account = await bailiff();
    await submit(account, caseNumber('admin'));
    const withVideo = await db
      .getRepository(DailyReport)
      .findOneByOrFail({ accountId: account.id, workDate: DAY });
    const { identifiers } = await db.getRepository(DailyReport).insert({
      accountId: account.id,
      workDate: '2026-11-10',
      report: LONG_TEXT,
      reportFormat: 'text',
    });
    const textOnlyId = Number(identifiers[0].id);

    await expect(
      kpd.updateReport(withVideo.id, { report: LONG_TEXT }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(kpd.deleteReport(withVideo.id)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );

    const edited = await kpd.updateReport(textOnlyId, {
      report: `${LONG_TEXT}, дописано`,
    });
    expect(edited.editedByAdmin).toBe(true);
    await kpd.deleteReport(textOnlyId);
    expect(
      await db.getRepository(DailyReport).existsBy({ id: textOnlyId }),
    ).toBe(false);
  });

  it('should_page_and_filter_the_admin_list', async () => {
    const pssi = `ПССИ список ${suffix}`;
    const account = await bailiff(pssi);
    const number = caseNumber('list');
    await submit(account, number, 'ул. Первая 1');
    await submit(account, number, 'ул. Вторая 2');
    await submit(account, caseNumber('list-other'));

    const page = await service.list({
      pssi,
      case: ` ${number.toLowerCase()} `,
      limit: 1,
      offset: 0,
    });

    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      accountId: account.id,
      fullName: account.fullName,
      pssiName: pssi,
      caseNumber: number,
    });
    const byDay = await service.list({
      accountId: account.id,
      day: DAY,
      limit: 50,
      offset: 0,
    });
    expect(byDay.total).toBe(3);
  });

  // Последний рубеж за сервисом: строка без координат в базу не встаёт.
  it('should_refuse_a_trip_row_without_coordinates', async () => {
    const account = await bailiff();
    const view = await submit(account, caseNumber('no-position'));

    await expect(
      db.query(
        `INSERT INTO "video_report" ("id", "accountId", "caseId", "sessionId",
           "workDate", "startedAt", "region", "locality", "street",
           "latitude", "longitude", "accuracyM", "durationMs", "sizeBytes")
         SELECT $1, "accountId", "caseId", $2, "workDate", "startedAt",
           "region", "locality", "street", NULL, "longitude", "accuracyM",
           "durationMs", "sizeBytes"
         FROM "video_report" WHERE "id" = $3`,
        [randomUUID(), randomUUID(), view.id],
      ),
    ).rejects.toMatchObject({
      driverError: { code: '23502', column: 'latitude' },
    });
  });

  it('should_map_one_day_of_trips_by_time_with_the_list_filters', async () => {
    const pssi = `ПССИ карта ${suffix}`;
    const first = await bailiff(pssi);
    const second = await bailiff(pssi);
    const stranger = await bailiff(`ПССИ чужой ${suffix}`);
    const number = caseNumber('map');
    const later = await submit(first, number, 'ул. Поздняя 3', LATER_SAME_DAY);
    const earlier = await submit(
      second,
      caseNumber('map-other'),
      'ул. Ранняя 1',
    );
    await submit(first, number, 'ул. Завтрашняя 9', NEXT_DAY);
    await submit(stranger, caseNumber('map-stranger'));

    const map = await service.visitMap({ day: DAY, pssi });

    expect(map.day).toBe(DAY);
    expect(map.items.map((item) => item.id)).toEqual([earlier.id, later.id]);
    expect(map.items[1]).toMatchObject({
      accountId: first.id,
      fullName: first.fullName,
      pssiName: pssi,
      caseNumber: number,
      street: 'ул. Поздняя 3',
      latitude: POSITION.latitude,
      longitude: POSITION.longitude,
      accuracyM: 13,
    });

    const byCase = await service.visitMap({
      day: DAY,
      pssi,
      case: ` ${number.toLowerCase()} `,
    });
    expect(byCase.items.map((item) => item.id)).toEqual([later.id]);
  });

  // Обрезанная карта молча врала бы о дне — сверх предела отказ.
  it('should_refuse_a_map_over_the_limit_and_allow_exactly_the_limit', async () => {
    const pssi = `ПССИ предел ${suffix}`;
    const account = await bailiff(pssi);
    const number = caseNumber('limit');
    for (const street of ['ул. Первая 1', 'ул. Вторая 2', 'ул. Третья 3']) {
      await submit(account, number, street);
    }

    const getMany = jest.spyOn(SelectQueryBuilder.prototype, 'getMany');

    try {
      const error: unknown = await service
        .visitMap({ day: DAY, pssi }, 2)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(codeOf(error)).toBe('MAP_TOO_MANY');
      // Отказ — по подсчёту: строки дня не читались и не собирались.
      expect(getMany).not.toHaveBeenCalled();

      const exact = await service.visitMap({ day: DAY, pssi }, 3);
      expect(exact.items).toHaveLength(3);
      expect(getMany).toHaveBeenCalledTimes(1);
    } finally {
      getMany.mockRestore();
    }
  });

  it('should_delete_media_only_of_a_closed_case_and_keep_the_trip', async () => {
    const account = await bailiff();
    const number = caseNumber('delete');
    const view = await submit(account, number);

    const open: unknown = await service
      .deleteMedia(view.id, 'boss', NOW)
      .catch((caught: unknown) => caught);
    expect(codeOf(open)).toBe('CASE_OPEN');

    await service.setCaseClosed(view.caseId, true, 'boss', NOW);
    await service.deleteMedia(view.id, 'boss', NOW);

    expect(storage.deleteMany).toHaveBeenCalledWith([
      `video-reports/${view.id}.mp4`,
      `video-reports/${view.id}.jpg`,
    ]);
    const row = await db
      .getRepository(VideoReport)
      .findOneByOrFail({ id: view.id });
    expect(row.objectKey).toBeNull();
    expect(row.posterKey).toBeNull();
    expect(row.mediaDeletedBy).toBe('boss');
    expect(row.street).toBe('ул. Ленина 5');
    expect(await kpdText(account.id)).toContain(`дело №${number}`);
  });

  // Сотрудника удаляют строкой, видео уходят каскадом — файлы в MinIO должны
  // уйти следом, но только после коммита удаления.
  it('should_delete_media_of_a_removed_employee_after_commit_only', async () => {
    const kept = await bailiff();
    const keptView = await submit(kept, caseNumber('rm-rollback'));
    const removed = await bailiff();
    const view = await submit(removed, caseNumber('rm-commit'));
    storage.deleteMany.mockClear();

    await expect(
      db.transaction(async (manager) => {
        await manager.remove(kept);
        throw new Error('откат');
      }),
    ).rejects.toThrow('откат');
    expect(storage.deleteMany).not.toHaveBeenCalled();
    expect(
      await db.getRepository(VideoReport).existsBy({ id: keptView.id }),
    ).toBe(true);

    await db.transaction((manager) => manager.remove(removed));

    expect(storage.deleteMany).toHaveBeenCalledTimes(1);
    expect(storage.deleteMany).toHaveBeenCalledWith([
      `video-reports/${view.id}.mp4`,
      `video-reports/${view.id}.jpg`,
    ]);
    expect(await db.getRepository(VideoReport).existsBy({ id: view.id })).toBe(
      false,
    );
  });

  // Откат вложенной транзакции (точки сохранения) отменяет удаление, и файлы
  // этого сотрудника трогать нельзя, даже если внешняя транзакция закоммитится.
  it('should_keep_media_when_a_nested_removal_was_rolled_back', async () => {
    const account = await bailiff();
    const view = await submit(account, caseNumber('rm-nested'));
    storage.deleteMany.mockClear();

    await db.transaction(async (outer) => {
      await expect(
        outer.transaction(async (inner) => {
          await inner.remove(account);
          throw new Error('откат вложенной');
        }),
      ).rejects.toThrow('откат вложенной');
    });

    expect(storage.deleteMany).not.toHaveBeenCalled();
    expect(await db.getRepository(VideoReport).existsBy({ id: view.id })).toBe(
      true,
    );
  });
});
