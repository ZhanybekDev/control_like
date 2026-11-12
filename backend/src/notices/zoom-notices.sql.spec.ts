import { BadRequestException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { dataSourceOptions } from '../config/typeorm.config';
import { User } from '../users/entities/user.entity';
import { ZoomApiError } from '../zoom/zoom.errors';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { ZoomRegistrant } from './entities/zoom-registrant.entity';
import { NoticesService } from './notices.service';
import { ZoomNoticesService } from './zoom-notices.service';

/**
 * Zoom-уведомления против настоящего PostgreSQL; Zoom подменён. Кто
 * регистрируется и под каким именем, что при сбое Zoom, окно показа,
 * регистрация опоздавших при клике.
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';
const MINUTE = 60_000;
const LINK = 'https://us06web.zoom.us/j/85012345678?pwd=abc';

describe('ZoomNoticesService (PostgreSQL)', () => {
  let db: DataSource;
  let notices: NoticesService;
  let zoomNotices: ZoomNoticesService;
  const suffix = randomBytes(4).toString('hex');
  const title = `zt_pos_${suffix}`;
  const accounts: number[] = [];
  const users: number[] = [];
  let admin: AuthenticatedUser;
  let registrantSeq = 0;

  const client = {
    getMeeting: jest.fn(),
    enableRegistration: jest.fn(() => Promise.resolve()),
    addRegistrants: jest.fn(
      (_c: unknown, _id: string, people: { email: string }[]) =>
        Promise.resolve(
          people.map((p) => ({
            email: p.email,
            registrantId: `r${++registrantSeq}`,
            joinUrl: `https://zoom.us/w/85012345678?tk=${registrantSeq}`,
          })),
        ),
    ),
    listParticipants: jest.fn(),
    addRegistrant: jest.fn(
      async (_c: unknown, _id: string, p: { email: string }) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        registrantSeq += 1;
        return {
          email: p.email,
          registrantId: `r${registrantSeq}`,
          joinUrl: `https://zoom.us/w/85012345678?tk=${registrantSeq}`,
        };
      },
    ),
  };
  const credentials = {
    requireCredentials: () => ({
      accountId: 'ACC',
      clientId: 'CID',
      clientSecret: 'SECRET',
    }),
  };

  const meetingAt = (start: Date, type = 2) =>
    client.getMeeting.mockResolvedValue({
      id: '85012345678',
      type,
      topic: 'Планёрка',
      startTime: start,
      durationMinutes: 60,
    });

  const employee = async (
    fullName: string,
    fields: Partial<Account> = {},
  ): Promise<AuthenticatedUser> => {
    const login = `zt_${randomBytes(4).toString('hex')}`;
    const { identifiers } = await db.getRepository(Account).insert({
      username: login,
      fullName,
      position: title,
      phone: `+996${randomInt(100000000, 999999999)}`,
      isActive: true,
      ...fields,
    });
    accounts.push(Number(identifiers[0].id));
    const user = await db
      .getRepository(User)
      .save({ username: login, passwordHash: 'x', role: 'user' });
    users.push(user.id);
    return { id: user.id, username: login } as AuthenticatedUser;
  };

  const create = (start: Date, extra: Record<string, unknown> = {}) => {
    meetingAt(start);
    return zoomNotices.create(
      {
        kind: 'zoom',
        title: `Планёрка ${suffix}`,
        body: '',
        linkUrl: LINK,
        positions: [title],
        ...extra,
      },
      admin,
    );
  };

  /** Сдвинуть встречу во времени — создать прошедшую сервис не даст. */
  const moveTo = async (noticeId: number, start: Date): Promise<void> => {
    await db.query(
      `UPDATE "mandatory_notice" SET "startsAt" = $2, "endsAt" = $2::timestamptz + interval '60 minutes' WHERE "id" = $1`,
      [noticeId, start],
    );
  };

  const pendingIds = async (user: AuthenticatedUser) =>
    (await notices.pending(user)).map((n) => n.id);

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
    zoomNotices = new ZoomNoticesService(
      db,
      notices,
      client as never,
      credentials as never,
    );
    await db.query(
      `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
      [title],
    );
    admin = await employee('Админ Zoom', { position: 'zt_none' });
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => {
    await db.query(`DELETE FROM "mandatory_notice" WHERE "title" LIKE $1`, [
      `%${suffix}`,
    ]);
    await db.getRepository(Account).delete({ id: In(accounts) });
    await db.getRepository(User).delete({ id: In(users) });
    await db.query(
      `DELETE FROM "config_option" WHERE "category" = 'position' AND "value" = $1`,
      [title],
    );
    await db.destroy();
  });

  it('should_register_each_recipient_under_their_subdivision', async () => {
    await employee('Районный', { pssiName: 'Аламудун райондук САКБ' });
    await employee('Прикомандированный', {
      pssiName: 'Нарын райондук САКБ',
      secondedTo: 'Ош шаардык САКБ',
      secondedFrom: '2026-01-01',
      secondedUntil: null,
    });
    const start = new Date(Date.now() + 10 * MINUTE);

    const notice = await create(start);

    expect(client.enableRegistration).toHaveBeenCalledWith(
      expect.anything(),
      '85012345678',
    );
    const names = client.addRegistrants.mock.calls[0][2].map(
      (p: { firstName: string }) => p.firstName,
    );
    expect(names).toEqual(
      expect.arrayContaining(['Аламудун райондук САКБ', 'Ош шаардык САКБ']),
    );
    expect(notice).toMatchObject({ kind: 'zoom', total: 2 });
    expect(new Date(notice.startsAt!).getTime()).toBe(start.getTime());
    expect(new Date(notice.endsAt!).getTime()).toBe(
      start.getTime() + 60 * MINUTE,
    );
    const rows = await db
      .getRepository(ZoomRegistrant)
      .find({ where: { noticeId: notice.id } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.joinUrl.startsWith('https://zoom.us/w/'))).toBe(
      true,
    );
  });

  it('should_create_nothing_when_zoom_fails', async () => {
    client.addRegistrants.mockRejectedValueOnce(
      new ZoomApiError(400, 300, 'Registration has not been enabled'),
    );
    const before = (await notices.list()).length;

    await expect(create(new Date(Date.now() + 10 * MINUTE))).rejects.toThrow(
      new BadRequestException('Zoom: Registration has not been enabled'),
    );
    expect((await notices.list()).length).toBe(before);
  });

  it('should_reject_recurring_or_personal_room', async () => {
    meetingAt(new Date(Date.now() + 10 * MINUTE), 8);
    await expect(
      zoomNotices.create(
        {
          kind: 'zoom',
          title: `Повтор ${suffix}`,
          linkUrl: LINK,
          positions: [title],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      zoomNotices.create(
        {
          kind: 'zoom',
          title: `Комната ${suffix}`,
          linkUrl: 'https://zoom.us/my/ssi.room',
          positions: [title],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should_show_the_window_from_30_minutes_before_until_the_end', async () => {
    const reader = await employee('Читатель окна');
    const late = await create(new Date(Date.now() + 31 * MINUTE));
    const soon = await create(new Date(Date.now() + 29 * MINUTE));
    const over = await create(new Date(Date.now() + 10 * MINUTE));
    await moveTo(over.id, new Date(Date.now() - 61 * MINUTE));

    const ids = await pendingIds(reader);
    expect(ids).toContain(soon.id);
    expect(ids).not.toContain(late.id);
    expect(ids).not.toContain(over.id);

    await zoomNotices.join(soon.id, reader);
    expect(await pendingIds(reader)).not.toContain(soon.id);
  });

  it('should_register_late_recipient_on_click_once_even_on_double_click', async () => {
    const notice = await create(new Date(Date.now() + 10 * MINUTE));
    const newcomer = await employee('Новенький', {
      pssiName: 'Талас шаардык САКБ',
    });

    const [first, second] = await Promise.all([
      zoomNotices.join(notice.id, newcomer),
      zoomNotices.join(notice.id, newcomer),
    ]);

    expect(client.addRegistrant).toHaveBeenCalledTimes(1);
    expect(client.addRegistrant.mock.calls[0][2]).toMatchObject({
      firstName: 'Талас шаардык САКБ',
    });
    expect(first).toBe(second);
    expect(first).toMatch(/^https:\/\/zoom\.us\/w\//);
  });

  it('should_refuse_ack_on_a_zoom_notice', async () => {
    const reader = await employee('Без «Сделал»');
    const notice = await create(new Date(Date.now() + 10 * MINUTE));

    await expect(notices.ack(notice.id, reader)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  /** Уведомление поимённо на двоих новых — чтобы отчёт не смешивался с другими тестами. */
  const pairNotice = async (start: Date) => {
    const a = await employee('Был на встрече', { position: 'zt_none' });
    const b = await employee('Не был', { position: 'zt_none' });
    const ids = await db.query<{ id: number }[]>(
      `SELECT "id" FROM "account" WHERE "username" = ANY($1) ORDER BY "fullName"`,
      [[a.username, b.username]],
    );
    const notice = await create(new Date(Date.now() + 10 * MINUTE), {
      positions: [],
      accountIds: ids.map((row) => Number(row.id)),
    });
    await moveTo(notice.id, start);
    const rows = await db
      .getRepository(ZoomRegistrant)
      .find({ where: { noticeId: notice.id }, relations: { account: true } });
    const byName = new Map(rows.map((r) => [r.account.fullName, r]));
    return {
      notice,
      was: byName.get('Был на встрече')!,
      wasNot: byName.get('Не был')!,
    };
  };

  it('should_mark_attended_by_registrant_id_and_keep_it_when_report_fails', async () => {
    const { notice, was } = await pairNotice(
      new Date(Date.now() - 90 * MINUTE),
    );
    client.listParticipants.mockResolvedValueOnce([
      { registrantId: was.registrantId },
      { registrantId: null },
    ]);

    await zoomNotices.fetchReport(notice.id);

    const { notice: stats, recipients } = await notices.detail(notice.id);
    expect(stats).toMatchObject({ total: 2, acked: 1, zoomReportError: null });
    expect(stats.zoomReportAt).not.toBeNull();
    expect(
      Object.fromEntries(recipients.map((r) => [r.fullName, r.attended])),
    ).toEqual({ 'Был на встрече': true, 'Не был': false });

    client.listParticipants.mockRejectedValueOnce(
      new ZoomApiError(404, 3001, 'Meeting does not exist.'),
    );
    await zoomNotices.fetchReport(notice.id);

    const after = await notices.detail(notice.id);
    expect(after.notice).toMatchObject({
      acked: 1,
      zoomReportError: 'Meeting does not exist.',
    });
  });

  it('should_fetch_due_reports_only_and_survive_one_failure', async () => {
    const first = await pairNotice(new Date(Date.now() - 80 * MINUTE));
    const second = await pairNotice(new Date(Date.now() - 75 * MINUTE));
    const recent = await pairNotice(new Date(Date.now() - 65 * MINUTE));
    let calls = 0;
    client.listParticipants.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('сеть упала'))
        : Promise.resolve([]);
    });

    await zoomNotices.fetchDueReports(new Date());

    const reportAt = async (id: number) =>
      (await notices.detail(id)).notice.zoomReportAt;
    // Первый по очереди упал, второй всё равно забран; закончившийся
    // 5 минут назад ещё не трогали.
    const done = [
      await reportAt(first.notice.id),
      await reportAt(second.notice.id),
    ];
    expect(done.filter((value) => value !== null)).toHaveLength(1);
    expect(await reportAt(recent.notice.id)).toBeNull();
  });

  it('should_never_unmark_someone_who_attended', async () => {
    const { notice, was } = await pairNotice(
      new Date(Date.now() - 100 * MINUTE),
    );
    client.listParticipants.mockResolvedValueOnce([
      { registrantId: was.registrantId },
    ]);
    await zoomNotices.fetchReport(notice.id);
    client.listParticipants.mockResolvedValueOnce([]);

    await zoomNotices.fetchReport(notice.id);

    expect((await notices.detail(notice.id)).notice.acked).toBe(1);
  });

  // Отчёт за первые минуты может быть неполным: в первые часы после конца
  // встречи крон забирает его снова, позже — нет.
  it('should_refetch_a_fresh_report_for_a_few_hours_after_the_end', async () => {
    const fresh = await pairNotice(new Date(Date.now() - 120 * MINUTE));
    const old = await pairNotice(new Date(Date.now() - 300 * MINUTE));
    await db.query(
      `UPDATE "mandatory_notice" SET "zoomReportAt" = now() - interval '40 minutes' WHERE "id" = ANY($1)`,
      [[fresh.notice.id, old.notice.id]],
    );
    client.listParticipants.mockReset();
    client.listParticipants.mockResolvedValue([]);

    await zoomNotices.fetchDueReports(new Date());

    const meetings = client.listParticipants.mock.calls.length;
    const reportAt = async (id: number) =>
      new Date((await notices.detail(id)).notice.zoomReportAt!).getTime();
    expect(meetings).toBeGreaterThanOrEqual(1);
    expect(await reportAt(fresh.notice.id)).toBeGreaterThan(
      Date.now() - 5 * MINUTE,
    );
    expect(await reportAt(old.notice.id)).toBeLessThan(
      Date.now() - 30 * MINUTE,
    );
  });

  it('should_refuse_a_meeting_that_is_already_over', async () => {
    await expect(
      create(new Date(Date.now() - 2 * 60 * MINUTE)),
    ).rejects.toThrow('Встреча в Zoom уже закончилась');
    expect(client.enableRegistration).not.toHaveBeenCalled();
  });
});
