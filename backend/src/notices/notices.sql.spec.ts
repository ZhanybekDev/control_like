import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { dataSourceOptions } from '../config/typeorm.config';
import { User } from '../users/entities/user.entity';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { NoticesService } from './notices.service';

/**
 * Обязательные уведомления против настоящего PostgreSQL: кому показывается
 * (должность, действующая карточка, логин ↔ карточка по ключу логина),
 * «Сделал», отчёт «кто принял, кто нет», снятие.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';

describe('NoticesService (PostgreSQL)', () => {
  let db: DataSource;
  let notices: NoticesService;
  const suffix = randomBytes(4).toString('hex');
  const position = (base: string): string => `nt_${base}_${suffix}`;
  const accounts: number[] = [];
  const users: number[] = [];
  const created: number[] = [];
  let admin: AuthenticatedUser;

  /** Сотрудник с логином: возвращает сессию его логина. */
  const employee = async (
    fullName: string,
    title: string,
    isActive = true,
  ): Promise<AuthenticatedUser> => {
    const login = `nt_${randomBytes(4).toString('hex')}`;
    const { identifiers } = await db.getRepository(Account).insert({
      username: login,
      fullName,
      position: title,
      phone: `+996${randomInt(100000000, 999999999)}`,
      isActive,
    });
    accounts.push(Number(identifiers[0].id));
    const user = await db
      .getRepository(User)
      .save({ username: login, passwordHash: 'x', role: 'user' });
    users.push(user.id);
    return { id: user.id, username: login } as AuthenticatedUser;
  };

  /** Карточка без логина: на сайт не заходит. */
  const cardWithoutLogin = async (
    fullName: string,
    title: string,
  ): Promise<number> => {
    const { identifiers } = await db.getRepository(Account).insert({
      username: `nt_card_${randomBytes(4).toString('hex')}`,
      fullName,
      position: title,
      phone: `+996${randomInt(100000000, 999999999)}`,
      isActive: true,
    });
    const id = Number(identifiers[0].id);
    accounts.push(id);
    return id;
  };

  const accountIdOf = async (user: AuthenticatedUser): Promise<number> => {
    const [row] = await db.query<{ id: number }[]>(
      `SELECT "id" FROM "account" WHERE "username" = $1`,
      [user.username],
    );
    return Number(row.id);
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
    for (const base of ['clerk', 'judge']) {
      await db.query(
        `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
        [position(base)],
      );
    }
    admin = await employee('Админ', position('judge'));
  });

  afterAll(async () => {
    await db.getRepository(MandatoryNotice).delete({ id: In(created) });
    await db.getRepository(Account).delete({ id: In(accounts) });
    await db.getRepository(User).delete({ id: In(users) });
    await db.query(
      `DELETE FROM "config_option" WHERE "category" = 'position' AND "value" = ANY($1)`,
      [[position('clerk'), position('judge')]],
    );
    await db.destroy();
  });

  it('should_refuse_a_notice_without_text_and_link_or_with_an_unknown_position', async () => {
    await expect(
      notices.create(
        {
          title: 'Пусто',
          body: '',
          linkUrl: null,
          positions: [position('clerk')],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      notices.create(
        { title: 'Опечатка', body: 'Текст', positions: ['нет такой'] },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Показывается тем, у кого должность из уведомления, пока не нажали
  // «Сделал»; после — больше не показывается, отчёт видит отметку.
  it('should_show_a_notice_by_position_until_acknowledged', async () => {
    const first = await employee('Бекова Бермет', position('clerk'));
    const second = await employee('Асанов Асан', position('clerk'));
    const other = await employee('Судья', position('judge'));
    await employee('Уволенный', position('clerk'), false);

    const notice = await notices.create(
      {
        title: 'Прочитать приказ',
        body: 'Ознакомьтесь до пятницы',
        linkUrl: 'https://example.com/order',
        positions: [position('clerk')],
      },
      admin,
    );
    created.push(notice.id);
    expect(notice).toMatchObject({ total: 2, acked: 0 });

    expect((await notices.pending(first)).map((n) => n.id)).toContain(
      notice.id,
    );
    expect((await notices.pending(other)).map((n) => n.id)).not.toContain(
      notice.id,
    );

    await notices.ack(notice.id, first);
    await notices.ack(notice.id, first); // повтор — не ошибка
    expect((await notices.pending(first)).map((n) => n.id)).not.toContain(
      notice.id,
    );
    expect((await notices.pending(second)).map((n) => n.id)).toContain(
      notice.id,
    );

    const { notice: stats, recipients } = await notices.detail(notice.id);
    expect(stats).toMatchObject({ total: 2, acked: 1 });
    // Не принявшие — первыми.
    expect(
      recipients.map((r) => [r.fullName, r.ackedAt === null ? 'нет' : 'да']),
    ).toEqual([
      ['Асанов Асан', 'нет'],
      ['Бекова Бермет', 'да'],
    ]);
  });

  it('should_refuse_to_acknowledge_someone_elses_notice', async () => {
    const [notice] = await notices.list();
    const outsider = await employee('Посторонний', position('judge'));

    await expect(notices.ack(notice.id, outsider)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // Снятое уведомление больше не показывается, отчёт остаётся.
  it('should_stop_showing_an_archived_notice', async () => {
    const reader = await employee('Читатель', position('clerk'));
    const notice = await notices.create(
      { title: 'Временное', body: 'Текст', positions: [position('clerk')] },
      admin,
    );
    created.push(notice.id);
    expect((await notices.pending(reader)).map((n) => n.id)).toContain(
      notice.id,
    );

    await notices.archive(notice.id, admin);

    expect((await notices.pending(reader)).map((n) => n.id)).not.toContain(
      notice.id,
    );
    expect((await notices.detail(notice.id)).notice.archivedAt).not.toBeNull();
    await expect(notices.archive(notice.id, admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // Поимённо: сотрудник без подходящей должности всё равно получает.
  it('should_reach_people_picked_by_name_without_matching_position', async () => {
    const picked = await employee('Выбранный Поимённо', position('judge'));
    const notice = await notices.create(
      {
        title: 'Лично вам',
        body: 'Текст',
        positions: [],
        accountIds: [await accountIdOf(picked)],
      },
      admin,
    );
    created.push(notice.id);

    expect(notice).toMatchObject({ total: 1, acked: 0 });
    expect((await notices.pending(picked)).map((n) => n.id)).toContain(
      notice.id,
    );
    expect((await notices.pending(admin)).map((n) => n.id)).not.toContain(
      notice.id,
    );
  });

  // Без логина уведомление не увидеть — в получателях такой карточки нет.
  it('should_skip_cards_without_login', async () => {
    const reader = await employee('С логином', position('clerk'));
    await cardWithoutLogin('Без логина', position('clerk'));
    const notice = await notices.create(
      {
        title: 'Только с логином',
        body: 'Текст',
        positions: [position('clerk')],
      },
      admin,
    );
    created.push(notice.id);

    const { recipients } = await notices.detail(notice.id);
    const names = recipients.map((r) => r.fullName);
    expect(names).toContain('С логином');
    expect(names).not.toContain('Без логина');
    expect((await notices.pending(reader)).map((n) => n.id)).toContain(
      notice.id,
    );
  });

  it('should_reject_when_no_positions_and_no_people', async () => {
    await expect(
      notices.create(
        { title: 'Никому', body: 'Текст', positions: [], accountIds: [] },
        admin,
      ),
    ).rejects.toThrow('Выберите должности или сотрудников');
    const fired = await employee(
      'Уволенный поимённо',
      position('judge'),
      false,
    );
    await expect(
      notices.create(
        {
          title: 'Уволенному',
          body: 'Текст',
          positions: [],
          accountIds: [await accountIdOf(fired)],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    const noLogin = await cardWithoutLogin('Без логина 2', position('judge'));
    await expect(
      notices.create(
        {
          title: 'Без логина',
          body: 'Текст',
          positions: [],
          accountIds: [noLogin],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should_offer_only_active_cards_with_login_as_candidates', async () => {
    const active = await employee('Кандидат Активный', position('clerk'));
    const fired = await employee(
      'Кандидат Уволенный',
      position('clerk'),
      false,
    );
    const noLogin = await cardWithoutLogin(
      'Кандидат Без Логина',
      position('clerk'),
    );

    const ids = (await notices.candidates()).map((c) => c.accountId);

    expect(ids).toContain(await accountIdOf(active));
    expect(ids).not.toContain(await accountIdOf(fired));
    expect(ids).not.toContain(noLogin);
  });
  // Сверка состава: получатель видит действующих сотрудников своего ПССИ
  // (с логином и без, без уволенных и чужих), отвечает «верно» или
  // «расхождения»; без ответа принять нельзя, отчёт считает расхождения.
  it('should_show_the_pssi_roster_and_require_an_answer', async () => {
    const pssi = `nt_pssi_${suffix}`;
    const placeIn = async (
      user: AuthenticatedUser,
      name: string,
    ): Promise<void> => {
      await db.query(
        `UPDATE "account" SET "pssiName" = $2 WHERE "username" = $1`,
        [user.username, name],
      );
    };
    const senior = await employee('Улуков Улан', position('judge'));
    const agrees = await employee('Тологонов Тилек', position('judge'));
    await placeIn(senior, pssi);
    await placeIn(agrees, `${pssi}_other`);
    const clerk = await cardWithoutLogin('Асанова Айгуль', position('clerk'));
    const fired = await cardWithoutLogin('Уволенный Уулу', position('clerk'));
    await db.query(
      `UPDATE "account" SET "pssiName" = $2, "isActive" = ("id" = $1)
       WHERE "id" IN ($1, $3)`,
      [clerk, pssi, fired],
    );
    // Наш, сейчас в командировке; к нам из соседнего ПССИ; к нам — но срок вышел.
    const away = await cardWithoutLogin('Бакиров Бакыт', position('clerk'));
    const guest = await cardWithoutLogin('Жумалиев Жоомарт', position('clerk'));
    const gone = await cardWithoutLogin('Эсенов Эрмек', position('clerk'));
    await db.query(
      `UPDATE "account" SET "pssiName" = $2, "secondedTo" = $3,
         "secondedFrom" = '2020-01-01', "secondedUntil" = NULL WHERE "id" = $1`,
      [away, pssi, `${pssi}_other`],
    );
    await db.query(
      `UPDATE "account" SET "pssiName" = $3, "secondedTo" = $2,
         "secondedFrom" = '2020-01-01', "secondedUntil" = '2999-12-31'
       WHERE "id" = $1`,
      [guest, pssi, `${pssi}_other`],
    );
    await db.query(
      `UPDATE "account" SET "pssiName" = $3, "secondedTo" = $2,
         "secondedFrom" = '2020-01-01', "secondedUntil" = '2020-02-01'
       WHERE "id" = $1`,
      [gone, pssi, `${pssi}_other`],
    );

    const notice = await notices.create(
      {
        title: 'Проверьте список сотрудников',
        titleKy: 'Кызматкерлердин тизмесин текшериңиз',
        body: 'Сверьте состав',
        linkUrl: 'https://wa.me/996551356350',
        positions: [position('judge')],
        pssiRoster: true,
      },
      admin,
    );
    created.push(notice.id);
    expect(notice).toMatchObject({
      pssiRoster: true,
      titleKy: 'Кызматкерлердин тизмесин текшериңиз',
      bodyKy: null,
      mismatched: 0,
    });

    const shown = (await notices.pending(senior)).find(
      (n) => n.id === notice.id,
    );
    expect(shown?.pssiName).toBe(pssi);
    // Командированные первыми, остальные по алфавиту; чужой с истёкшим сроком — нет.
    expect(
      shown?.roster?.map((r) => [r.fullName, r.secondment?.direction ?? null]),
    ).toEqual([
      ['Бакиров Бакыт', 'out'],
      ['Жумалиев Жоомарт', 'in'],
      ['Асанова Айгуль', null],
      ['Улуков Улан', null],
    ]);
    expect(shown?.roster?.[0].secondment).toEqual({
      direction: 'out',
      pssiName: `${pssi}_other`,
      from: '2020-01-01',
      until: null,
    });
    expect(shown?.roster?.[1].secondment).toMatchObject({
      direction: 'in',
      pssiName: `${pssi}_other`,
      until: '2999-12-31',
    });

    await expect(notices.ack(notice.id, senior)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await notices.ack(notice.id, senior, 'mismatch');
    await notices.ack(notice.id, senior, 'confirmed'); // повтор — первый ответ остаётся
    await notices.ack(notice.id, agrees, 'confirmed');

    const { notice: stats, recipients } = await notices.detail(notice.id);
    expect(stats).toMatchObject({ mismatched: 1 });
    const answers = new Map(recipients.map((r) => [r.fullName, r.answer]));
    expect(answers.get('Улуков Улан')).toBe('mismatch');
    expect(answers.get('Тологонов Тилек')).toBe('confirmed');
  });

  it('should_require_a_link_for_corrections_in_a_roster_check', async () => {
    await expect(
      notices.create(
        {
          title: 'Сверка без ссылки',
          body: 'Сверьте состав',
          positions: [position('judge')],
          pssiRoster: true,
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should_refuse_an_answer_to_a_notice_without_a_question', async () => {
    const reader = await employee('Читатель', position('clerk'));
    const notice = await notices.create(
      { title: 'Без вопроса', body: 'Текст', positions: [position('clerk')] },
      admin,
    );
    created.push(notice.id);
    expect(
      (await notices.pending(reader)).find((n) => n.id === notice.id),
    ).toMatchObject({ pssiName: null, roster: null });
    await expect(
      notices.ack(notice.id, reader, 'confirmed'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
