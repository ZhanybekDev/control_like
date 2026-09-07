import { BadRequestException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { Account } from '../accounts/entities/account.entity';
import { ActivityService, plainReport } from './activity.service';
import { FLAG_LATE } from './attendance.constants';
import { Shift } from './entities/shift.entity';
import { User } from '../users/entities/user.entity';
import { RolesService } from '../roles/roles.service';

const BISHKEK_OFFSET_HOURS = 6;

function shift(overrides: Partial<Shift>): Shift {
  return {
    id: 1,
    accountId: 7,
    checkinAt: new Date('2026-08-17T03:00:00Z'),
    checkinPhoto: null,
    workDate: '2026-08-17',
    checkinLat: null,
    checkinLon: null,
    checkinAcc: null,
    checkinIp: null,
    checkoutAt: null,
    checkoutLat: null,
    checkoutLon: null,
    checkoutIp: null,
    report: null,
    flags: [],
    createdAt: new Date('2026-08-17T03:00:00Z'),
    account: {} as Account,
    ...overrides,
  };
}

function staff(overrides: Partial<Account>): Account {
  return {
    id: 7,
    username: 'ivan',
    fullName: 'Иван Иванов',
    pssiName: 'Центральный аппарат',
    isActive: true,
    telegramChatId: '555',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as Account;
}

/**
 * Текстовая проекция отчёта — то, что видит администратор в форме правки.
 *
 * Появилась потому, что администратор открывал правку форматированного отчёта и
 * получал в поле JSON вместо текста сотрудника. Без этих тестов починка держится
 * на памяти: кто-нибудь решит, что проекция лишняя, вернёт в форму сам отчёт, и
 * гейты останутся зелёными.
 */
describe('plainReport', () => {
  it('текстовый отчёт отдаётся как есть', () => {
    expect(plainReport('Разобрал заявки', 'text')).toBe('Разобрал заявки');
  });

  it('пустой отчёт остаётся пустым', () => {
    expect(plainReport(null, 'text')).toBeNull();
    expect(plainReport(null, 'doc')).toBeNull();
  });

  it('документ разворачивается в читаемый текст без разметки', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Что сделал' }],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'закрыл три задачи' }],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(plainReport(doc, 'doc')).toBe('Что сделал\nзакрыл три задачи');
  });

  // Текст сотрудника важнее аккуратности вывода: по сырому значению видно, что
  // случилось, а пустота не сказала бы ничего.
  it('битый документ отдаётся сырым, а не роняет вызов', () => {
    expect(plainReport('не json вовсе', 'doc')).toBe('не json вовсе');
  });

  it('неизвестные узлы в документе не попадают в текст', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'iframe', attrs: { src: 'https://evil.example' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'отчёт' }] },
      ],
    });

    expect(plainReport(doc, 'doc')).toBe('отчёт');
  });
});

describe('ActivityService', () => {
  let service: ActivityService;
  let shifts: {
    find: jest.Mock;
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let accounts: {
    find: jest.Mock;
    findOneByOrFail: jest.Mock;
    query: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let users: { find: jest.Mock };
  // Освобождённых ролей по умолчанию нет: старые ожидания остаются в силе.
  const rolesService = { roleCodesWithoutKpd: jest.fn() };
  let qb: Record<string, jest.Mock>;

  beforeEach(async () => {
    qb = {};
    for (const name of [
      'select',
      'addSelect',
      'where',
      'andWhere',
      'orderBy',
      'groupBy',
      'setParameter',
    ]) {
      qb[name] = jest.fn(() => qb);
    }
    qb.getRawMany = jest.fn().mockResolvedValue([]);
    qb.getMany = jest.fn().mockResolvedValue([]);

    shifts = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      findOneBy: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn(() => qb),
    };
    accounts = {
      find: jest.fn().mockResolvedValue([]),
      findOneByOrFail: jest.fn(),
      query: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => qb),
    };
    users = { find: jest.fn().mockResolvedValue([]) };
    rolesService.roleCodesWithoutKpd.mockReset();
    rolesService.roleCodesWithoutKpd.mockResolvedValue([]);

    const module = await Test.createTestingModule({
      providers: [
        ActivityService,
        { provide: getRepositoryToken(Shift), useValue: shifts },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: getRepositoryToken(User), useValue: users },
        // Освобождённых от КПД ролей по умолчанию нет: лента ведёт себя так же,
        // как до появления признака, и старые ожидания остаются в силе.
        { provide: RolesService, useValue: rolesService },
      ],
    }).compile();

    service = module.get(ActivityService);
  });

  describe('границы месяца', () => {
    it.each([['август'], ['2026-13'], ['2026-00'], ['26-08'], ['']])(
      'отвергает неверный формат: %s',
      async (month) => {
        await expect(service.monthSummary(month)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      },
    );

    // Сводку открывают за прошедший период: место берётся на конец того месяца,
    // а не «сегодня», иначе прошлогодний отчёт переписывался бы задним числом.
    it('ставит откомандированного в принимающий район на конец месяца', async () => {
      accounts.find.mockResolvedValue([
        staff({
          id: 7,
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-08-01',
          secondedUntil: '2026-08-31',
        }),
      ]);

      const summary = await service.monthSummary('2026-08');

      expect(summary.rows[0].pssiName).toBe('ПССИ Нарын');
    });

    it('в другом месяце тот же сотрудник числится в родном районе', async () => {
      accounts.find.mockResolvedValue([
        staff({
          id: 7,
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-08-01',
          secondedUntil: '2026-08-31',
        }),
      ]);

      const summary = await service.monthSummary('2026-09');

      expect(summary.rows[0].pssiName).toBe('Центральный аппарат');
    });

    it('месяц начинается в местную полночь, а не в полночь UTC', async () => {
      await service.monthSummary('2026-08');

      const whereCalls = qb.where.mock.calls as [
        string,
        { start: Date; end: Date },
      ][];
      const params = whereCalls[0][1];
      // 00:00 в Бишкеке = 18:00 предыдущего дня по UTC.
      expect(params.start.toISOString()).toBe('2026-07-31T18:00:00.000Z');
      expect(params.end.toISOString()).toBe('2026-08-31T18:00:00.000Z');
      expect(params.start.getUTCHours()).toBe(24 - BISHKEK_OFFSET_HOURS);
    });

    it('декабрь переходит в январь следующего года', async () => {
      await service.monthSummary('2026-12');

      const whereCalls = qb.where.mock.calls as [
        string,
        { start: Date; end: Date },
      ][];
      const params = whereCalls[0][1];
      expect(params.end.toISOString()).toBe('2026-12-31T18:00:00.000Z');
    });
  });

  describe('связь аккаунта с логином', () => {
    it('джойн идёт по одному кандидату COALESCE, а не по OR двух столбцов', async () => {
      // Ник в Telegram может совпасть с ЛОГИНОМ другого сотрудника: через OR аккаунт
      // матчился бы на две строки `user`, и задачи считались бы дважды или
      // приписывались чужие.
      await service.monthSummary('2026-08');

      const queryCalls = accounts.query.mock.calls as [string, unknown[]][];
      const sql = queryCalls.map((call) => call[0]).join('\n');
      expect(sql).toContain('COALESCE(a."telegramUsername", a."username")');
      expect(sql).not.toContain('OR u."username"');
    });

    it('сотрудник без смен остаётся в сводке с нулями', async () => {
      accounts.find.mockResolvedValue([
        {
          id: 7,
          fullName: 'Иван Иванов',
          username: 'ivan',
          pssiName: 'ПССИ Ош',
          telegramChatId: '100',
        } as Account,
      ]);

      const summary = await service.monthSummary('2026-08');

      expect(summary.rows).toEqual([
        {
          accountId: 7,
          fullName: 'Иван Иванов',
          pssiName: 'ПССИ Ош',
          linked: true,
          shifts: 0,
          hours: 0,
          late: 0,
          flagged: 0,
          reports: 0,
          tasksAccepted: 0,
          tasksTotal: 0,
          proposals: 0,
        },
      ]);
    });

    it('сотрудник без привязанного Telegram остаётся в списке и помечен как не подключённый', async () => {
      // Показываем всех: без Telegram человек физически не может отметиться, и это
      // объяснение отсутствующих отчётов, а не повод скрыть его из сводки.
      accounts.find.mockResolvedValue([
        {
          id: 8,
          fullName: 'Без Телеграма',
          username: 'notg',
          pssiName: 'ПССИ Нарын',
          telegramChatId: null,
        } as Account,
      ]);

      const summary = await service.monthSummary('2026-08');

      expect(summary.rows[0]).toMatchObject({
        linked: false,
        shifts: 0,
        reports: 0,
      });
    });

    it('считает, сколько смен с написанным отчётом', async () => {
      accounts.find.mockResolvedValue([
        {
          id: 7,
          fullName: 'Иван',
          username: 'ivan',
          pssiName: 'ПССИ Ош',
        } as Account,
      ]);
      qb.getRawMany.mockResolvedValue([
        {
          accountId: 7,
          shifts: 5,
          seconds: '36000',
          late: 0,
          flagged: 0,
          reports: 3,
        },
      ]);

      const summary = await service.monthSummary('2026-08');

      // Пять смен, отчётов три: две остались без КПД.
      expect(summary.rows[0]).toMatchObject({ shifts: 5, reports: 3 });
    });

    it('без fullName показывается логин, а не пустая строка', async () => {
      accounts.find.mockResolvedValue([
        { id: 7, fullName: null, username: 'ivan' } as Account,
      ]);

      const summary = await service.monthSummary('2026-08');

      expect(summary.rows[0].fullName).toBe('ivan');
    });

    it('запрос действительно считает отчёты, а не только объявляет поле', async () => {
      // Прошлый тест мокал getRawMany и проходил даже когда агрегата в SQL не было:
      // из-за этого «КПД» показывал 0 у всех, и каждый выглядел как «не пишет».
      await service.monthSummary('2026-08');

      const selects = (qb.addSelect.mock.calls as [string, string][]).map(
        (call) => `${call[0]} as ${call[1]}`,
      );
      expect(selects.join('\n')).toContain('"report" IS NOT NULL');
      expect(selects.some((line) => line.endsWith('as reports'))).toBe(true);
    });

    it('агрегаты по сменам попадают в строку сотрудника', async () => {
      accounts.find.mockResolvedValue([
        { id: 7, fullName: 'Иван', username: 'ivan' } as Account,
      ]);
      qb.getRawMany.mockResolvedValue([
        { accountId: 7, shifts: 3, seconds: '28800', late: 1, flagged: 2 },
      ]);

      const summary = await service.monthSummary('2026-08');

      expect(summary.rows[0]).toMatchObject({
        shifts: 3,
        hours: 8,
        late: 1,
        flagged: 2,
      });
    });
  });

  describe('карточка сотрудника', () => {
    beforeEach(() => {
      accounts.findOneByOrFail.mockResolvedValue({
        id: 7,
        fullName: 'Иван',
        username: 'ivan',
      });
    });

    it('период фильтрует база, а не JS — история целиком не выбирается', async () => {
      await service.employeeCard(7, '2026-08');

      // find() без периода означал бы выборку всей истории сотрудника на каждое
      // открытие карточки.
      expect(shifts.find).not.toHaveBeenCalled();
      expect(shifts.createQueryBuilder).toHaveBeenCalled();
    });

    it('часы считаются только по закрытым сменам', async () => {
      qb.getMany.mockResolvedValue([
        shift({
          id: 1,
          checkinAt: new Date('2026-08-17T03:00:00Z'),
          checkoutAt: new Date('2026-08-17T11:00:00Z'),
        }),
        // Открытая смена ещё не состоялась: подмешивать её значит отдавать число,
        // которое меняется между двумя обновлениями страницы.
        shift({
          id: 2,
          checkinAt: new Date('2026-08-18T03:00:00Z'),
          checkoutAt: null,
        }),
      ]);

      const card = await service.employeeCard(7, '2026-08');

      expect(card.hours).toBe(8);
      expect(card.shifts).toHaveLength(2);
      expect(card.shifts[1].isOpen).toBe(true);
      expect(card.shifts[1].duration).toBeNull();
    });

    it('флаги переводятся на русский, отсутствие отчёта видно явно', async () => {
      qb.getMany.mockResolvedValue([
        shift({
          flags: [FLAG_LATE],
          checkoutAt: new Date('2026-08-17T11:30:00Z'),
          report: null,
        }),
      ]);

      const card = await service.employeeCard(7, '2026-08');

      expect(card.shifts[0].flagsTitle).toBe('опоздание');
      expect(card.shifts[0].report).toBeNull();
      expect(card.shifts[0].duration).toBe('8 ч 30 мин');
    });

    it('время смены показывается в местном поясе', async () => {
      qb.getMany.mockResolvedValue([
        shift({ checkinAt: new Date('2026-08-17T03:12:00Z') }),
      ]);

      const card = await service.employeeCard(7, '2026-08');

      // 03:12 UTC = 09:12 в Бишкеке.
      expect(card.shifts[0].checkinTime).toBe('09:12');
    });
  });

  describe('лента КПД за день', () => {
    const DAY = '2026-08-17';

    // Правило «день указывается как ГГГГ-ММ-ДД» никуда не делось — у него сменился
    // адресат: раньше его держал shiftsOfDay, теперь dayReport.
    it('отвергает неверный формат дня', async () => {
      await expect(service.dayReport('17.08.2026')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('в ленту попадает только смена с написанным отчётом', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, fullName: 'Иван Иванов' }),
        staff({ id: 8, fullName: 'Айгуль Токтосунова' }),
      ]);
      shifts.find.mockResolvedValue([
        shift({ id: 1, accountId: 7, report: 'Разобрал заявки по контрактам' }),
        shift({ id: 2, accountId: 8, report: null }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.entries.map((entry) => entry.fullName)).toEqual([
        'Иван Иванов',
      ]);
      expect(report.entries[0].report).toBe('Разобрал заявки по контрактам');
      expect(report.withoutReport.map((person) => person.fullName)).toEqual([
        'Айгуль Токтосунова',
      ]);
    });

    // Водитель отмечает день так же, но рассказывать ему нечего. Без признака
    // его пустая карточка выглядела бы точно как у забывшего написать, и
    // руководитель шёл бы спрашивать отчёт, которого не ждут.
    it('у роли без КПД отсутствие отчёта помечено как норма', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, username: 'ivanov', telegramUsername: null }),
        staff({ id: 8, username: 'driver', telegramUsername: null }),
      ]);
      shifts.find.mockResolvedValue([
        shift({ id: 1, accountId: 7, report: null }),
        shift({ id: 2, accountId: 8, report: null }),
      ]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);
      users.find.mockResolvedValue([{ username: 'driver' }]);

      const report = await service.dayReport(DAY);

      const byId = new Map(
        report.withoutReport.map((person) => [person.accountId, person]),
      );
      expect(byId.get(8)?.writesKpd).toBe(false);
      expect(byId.get(7)?.writesKpd).toBe(true);
    });

    // Освобождённых ролей обычно нет вовсе — тогда лишний запрос к логинам не
    // нужен, и признак у всех остаётся прежним.
    it('без освобождённых ролей логины не запрашиваются', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([shift({ accountId: 7, report: null })]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue([]);

      const report = await service.dayReport(DAY);

      expect(users.find).not.toHaveBeenCalled();
      expect(report.withoutReport[0].writesKpd).toBe(true);
    });

    // Пробел вместо отчёта — это отсутствие отчёта, а не отчёт. Иначе пустая строка
    // прошла бы в ленту и человек считался бы сдавшим.
    it('пробельный отчёт считается отсутствующим', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([shift({ accountId: 7, report: '   ' })]);

      const report = await service.dayReport(DAY);

      expect(report.entries).toHaveLength(0);
      expect(report.withoutReport).toHaveLength(1);
    });

    // «Смена ещё идёт» и «ушёл и не написал» — разные разговоры с человеком.
    it('незакрытая смена помечена отдельно', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: null, checkoutAt: null }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.withoutReport[0].isOpen).toBe(true);
    });

    // Лента отвечает на «кто сдал первым»: КПД пишут при уходе, поэтому порядок
    // задаёт время ухода, а не прихода. Пришедший раньше мог просидеть до вечера.
    it('сдавшие идут по времени сдачи, а не по времени прихода', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, fullName: 'Ранний приход, поздняя сдача' }),
        staff({ id: 8, fullName: 'Поздний приход, ранняя сдача' }),
      ]);
      shifts.find.mockResolvedValue([
        shift({
          id: 1,
          accountId: 7,
          report: 'Отчёт',
          checkinAt: new Date('2026-08-17T03:00:00Z'),
          checkoutAt: new Date('2026-08-17T14:00:00Z'),
        }),
        shift({
          id: 2,
          accountId: 8,
          report: 'Отчёт',
          checkinAt: new Date('2026-08-17T05:00:00Z'),
          checkoutAt: new Date('2026-08-17T11:00:00Z'),
        }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.entries.map((entry) => entry.fullName)).toEqual([
        'Поздний приход, ранняя сдача',
        'Ранний приход, поздняя сдача',
      ]);
    });

    // Пока отчёта нет, время — единственное, что вообще известно про день человека.
    // Без него список отвечает «не написал» на вопрос «а он сегодня приходил».
    it('у отметившегося без отчёта видно время прихода', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: null, checkoutAt: null }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.withoutReport[0]).toMatchObject({
        checkinTime: '09:00',
        checkoutTime: null,
        duration: null,
      });
    });

    // Опоздал и не написал — как раз тот, к кому идут с разговором.
    it('пометки смены едут и с теми, кто не написал', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: null, flags: ['late'] }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.withoutReport[0].flags).toEqual(['late']);
      expect(report.withoutReport[0].flagsTitle.length).toBeGreaterThan(0);
    });

    it('у ушедшего без отчёта видно и уход, и сколько он пробыл', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({
          accountId: 7,
          report: null,
          checkoutAt: new Date('2026-08-17T12:30:00Z'),
        }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.withoutReport[0]).toMatchObject({
        checkinTime: '09:00',
        checkoutTime: '18:30',
        duration: '9 ч 30 мин',
      });
    });

    it('не отметившиеся попадают в отдельный список с признаком Telegram', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, fullName: 'Иван Иванов' }),
        staff({ id: 9, fullName: 'Марат Осмонов', telegramChatId: null }),
      ]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: 'Отчёт за день' }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.absent).toEqual([
        {
          accountId: 9,
          fullName: 'Марат Осмонов',
          pssiName: 'Центральный аппарат',
          linked: false,
        },
      ]);
    });

    // Откомандированный попадает в ленту того района, где он в этот день
    // работает: иначе руководитель принимающего не увидит своего человека.
    it('ставит откомандированного в принимающий район', async () => {
      accounts.find.mockResolvedValue([
        staff({
          id: 7,
          fullName: 'Иван Иванов',
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-08-01',
          secondedUntil: '2026-08-31',
        }),
      ]);
      shifts.find.mockResolvedValue([]);

      const report = await service.dayReport(DAY);

      expect(report.absent[0].pssiName).toBe('ПССИ Нарын');
    });

    it('после срока командировки возвращает его в родной район', async () => {
      accounts.find.mockResolvedValue([
        staff({
          id: 7,
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-07-01',
          secondedUntil: '2026-07-31',
        }),
      ]);
      shifts.find.mockResolvedValue([]);

      const report = await service.dayReport(DAY);

      expect(report.absent[0].pssiName).toBe('Центральный аппарат');
    });

    it('день без единой смены перечисляет всех как не отметившихся', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 }), staff({ id: 8 })]);
      shifts.find.mockResolvedValue([]);

      const report = await service.dayReport(DAY);

      expect(report.entries).toHaveLength(0);
      expect(report.withoutReport).toHaveLength(0);
      expect(report.absent).toHaveLength(2);
    });

    // Смена отключённого сотрудника остаётся в базе — на неё ссылаются отчёты. Но в
    // ленте живых людей ей не место, и звать его «не сдавшим» тоже некуда.
    it('смена сотрудника вне списка действующих не попадает никуда', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: 'Отчёт' }),
        shift({ id: 2, accountId: 99, report: 'Отчёт уволенного' }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.entries).toHaveLength(1);
      expect(report.withoutReport).toHaveLength(0);
      expect(report.absent).toHaveLength(0);
    });

    it('день отбирается по workDate, а не по диапазону времени прихода', async () => {
      accounts.find.mockResolvedValue([]);
      shifts.find.mockResolvedValue([]);

      await service.dayReport(DAY);

      expect(shifts.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { workDate: DAY } }),
      );
    });

    it('флаги смены доходят до записи ленты', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      shifts.find.mockResolvedValue([
        shift({ accountId: 7, report: 'Отчёт', flags: [FLAG_LATE] }),
      ]);

      const report = await service.dayReport(DAY);

      expect(report.entries[0].flags).toEqual([FLAG_LATE]);
      expect(report.entries[0].flagsTitle).not.toBe('');
    });
  });

  describe('свои дни и свой день', () => {
    // Отдавать только дни со сменой нельзя: пропущенный день не появился бы в
    // списке, и сотрудник не узнал бы о собственном пробеле.
    it('отдаёт все дни месяца, а не только те, где есть смена', async () => {
      shifts.find.mockResolvedValue([
        { workDate: '2026-07-06', report: 'Отчёт за понедельник' },
        { workDate: '2026-07-07', report: null },
      ] as Shift[]);

      const days = await service.ownDays(7, '2026-07');

      expect(days).toHaveLength(31);
      const byDate = new Map(days.map((slot) => [slot.date, slot.state]));
      expect(byDate.get('2026-07-06')).toBe('reported');
      expect(byDate.get('2026-07-07')).toBe('no_report');
      expect(byDate.get('2026-07-08')).toBe('absent');
    });

    it('свежие дни сверху и выходные помечены', async () => {
      const days = await service.ownDays(7, '2026-07');

      expect(days[0].date).toBe('2026-07-31');
      expect(days.find((slot) => slot.date === '2026-07-04')?.isWeekend).toBe(
        true,
      );
    });

    // Пробельный отчёт — это отсутствие отчёта, а не отчёт.
    it('пробельный отчёт считается несданным', async () => {
      shifts.find.mockResolvedValue([
        { workDate: '2026-07-06', report: '   ' },
      ] as Shift[]);

      const days = await service.ownDays(7, '2026-07');

      expect(days.find((slot) => slot.date === '2026-07-06')?.state).toBe(
        'no_report',
      );
    });

    // День без отметки — нормальное состояние, а не ошибка запроса.
    it('день без смены отдаётся как обычный ответ, а не отказ', async () => {
      shifts.findOneBy.mockResolvedValue(null);

      await expect(service.ownDay(7, '2026-08-20')).resolves.toEqual({
        day: '2026-08-20',
        shift: null,
      });
    });

    it('в своём дне нет ни одного поля о других сотрудниках', async () => {
      shifts.findOneBy.mockResolvedValue(
        shift({
          report: 'Отчёт',
          checkoutAt: new Date('2026-08-17T12:00:00Z'),
        }),
      );

      const day = await service.ownDay(7, '2026-08-17');

      expect(Object.keys(day.shift ?? {}).sort()).toEqual([
        'checkinTime',
        'checkoutTime',
        'duration',
        'flags',
        'flagsTitle',
        'isOpen',
        'report',
        'reportFormat',
      ]);
    });

    it('отвергает неверный формат дня', async () => {
      await expect(service.ownDay(7, '17.08.2026')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('дни месяца', () => {
    it('отвергает неверный формат месяца', async () => {
      await expect(service.daysOfMonth('07.2026')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('свежие дни сверху, суббота и воскресенье помечены', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);

      const days = await service.daysOfMonth('2026-07');

      expect(days[0].date).toBe('2026-07-31');
      expect(days.at(-1)?.date).toBe('2026-07-01');
      const saturday = days.find((slot) => slot.date === '2026-07-04');
      const monday = days.find((slot) => slot.date === '2026-07-06');
      expect(saturday?.isWeekend).toBe(true);
      expect(monday?.isWeekend).toBe(false);
    });

    it('считает отметки, отчёты и не отметившихся', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7 }),
        staff({ id: 8 }),
        staff({ id: 9 }),
      ]);
      qb.getRawMany.mockResolvedValue([
        { date: '2026-07-06', checkins: 2, reports: 1 },
      ]);

      const days = await service.daysOfMonth('2026-07');
      const monday = days.find((slot) => slot.date === '2026-07-06');

      expect(monday).toEqual({
        date: '2026-07-06',
        checkins: 2,
        reports: 1,
        absent: 1,
        isWeekend: false,
      });
    });

    /**
     * Число слева и поимённый список в ленте обязаны сойтись.
     *
     * Отметка отключённого сотрудника попадала в делимое, а сам он в штат — нет:
     * список дней показывал «нет 34», лента перечисляла 35 имён, и непонятно,
     * какому числу верить. Смены отбираются по тому же штату, что и лента.
     */
    it('считает отметки только по действующим сотрудникам', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 }), staff({ id: 8 })]);

      await service.daysOfMonth('2026-07');

      const calls = qb.andWhere.mock.calls as unknown as [string, unknown][];
      const byStaff = calls.find(([sql]) => sql.includes('accountId'));
      expect(byStaff?.[0]).toContain('IN (:...ids)');
      expect(byStaff?.[1]).toEqual({ ids: [7, 8] });
    });

    /**
     * Пустой штат прячет дни — а они были.
     *
     * `IN ()` Postgres не разбирает, поэтому запрос не отправляется. Но вернуть
     * пустой список нельзя: интерфейс переведёт это как «в этом месяце не было
     * рабочих дней», то есть скажет неправду о другом. Дни остаются, счётчики
     * честно нулевые.
     */
    it('на пустом штате не ходит в базу, но дни всё равно отдаёт', async () => {
      accounts.find.mockResolvedValue([]);

      const days = await service.daysOfMonth('2026-07');

      expect(qb.getRawMany).not.toHaveBeenCalled();
      expect(days).toHaveLength(31);
      expect(days[0]).toMatchObject({ checkins: 0, reports: 0, absent: 0 });
    });

    /**
     * Страж, купленный дорого: без приведения к тексту сопоставление дней молча
     * ломается, и все счётчики становятся нулями.
     *
     * Драйвер разбирает колонку `date` в JS-Date на МЕСТНОЙ полуночи. На машине в
     * +06 её `toISOString()` отдаёт предыдущий день, а `String()` — «Thu Aug 27
     * 2026…». Мок query builder'а этого не покажет: он возвращает то, что ему
     * положили. Поймано только прогоном по живой базе — все дни показывали ноль
     * отметок при трёх существующих сменах.
     */
    it('день просит у базы строкой, а не датой', async () => {
      // Штат непустой: на пустом запрос к базе не отправляется вовсе.
      accounts.find.mockResolvedValue([staff({ id: 7 })]);

      await service.daysOfMonth('2026-07');

      // `qb` — мок без дженериков, поэтому его вызовы приходят как any: приводим
      // явно, чтобы линтер видел строку, а не «неизвестно что».
      const calls = qb.select.mock.calls as unknown as string[][];
      const selected = calls[0][0];
      expect(selected).toContain('TO_CHAR');
      expect(selected).toContain('YYYY-MM-DD');
    });

    // Сотрудник, заведённый позже, не должен числиться прогулявшим время до своего
    // появления в системе.
    it('не считает прогулом дни до того, как сотрудника завели', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, createdAt: new Date('2026-01-01T00:00:00Z') }),
        staff({ id: 8, createdAt: new Date('2026-07-20T00:00:00Z') }),
      ]);

      const days = await service.daysOfMonth('2026-07');

      expect(days.find((slot) => slot.date === '2026-07-06')?.absent).toBe(1);
      expect(days.find((slot) => slot.date === '2026-07-25')?.absent).toBe(2);
    });
  });
});
