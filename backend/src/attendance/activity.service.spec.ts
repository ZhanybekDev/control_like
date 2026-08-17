import { BadRequestException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { Account } from '../accounts/entities/account.entity';
import { ActivityService } from './activity.service';
import { FLAG_LATE } from './attendance.constants';
import { Shift } from './entities/shift.entity';

const BISHKEK_OFFSET_HOURS = 6;

function shift(overrides: Partial<Shift>): Shift {
  return {
    id: 1,
    accountId: 7,
    checkinAt: new Date('2026-08-17T03:00:00Z'),
    checkinLat: null,
    checkinLon: null,
    checkinAcc: null,
    checkinPhoto: '2026/08/17/a.jpg',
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

describe('ActivityService', () => {
  let service: ActivityService;
  let shifts: {
    find: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let accounts: {
    find: jest.Mock;
    findOneByOrFail: jest.Mock;
    query: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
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
      createQueryBuilder: jest.fn(() => qb),
    };
    accounts = {
      find: jest.fn().mockResolvedValue([]),
      findOneByOrFail: jest.fn(),
      query: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => qb),
    };

    const module = await Test.createTestingModule({
      providers: [
        ActivityService,
        { provide: getRepositoryToken(Shift), useValue: shifts },
        { provide: getRepositoryToken(Account), useValue: accounts },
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

  describe('смены за день', () => {
    it('фильтр «только с флагами» убирает чистые смены', async () => {
      qb.getMany.mockResolvedValue([
        shift({ id: 1, flags: [] }),
        shift({ id: 2, flags: [FLAG_LATE] }),
      ]);

      const flagged = await service.shiftsOfDay('2026-08-17', true);
      const all = await service.shiftsOfDay('2026-08-17', false);

      expect(flagged.map((row) => row.id)).toEqual([2]);
      expect(all).toHaveLength(2);
    });

    it('отвергает неверный формат дня', async () => {
      await expect(
        service.shiftsOfDay('17.08.2026', false),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('photoPathOf', () => {
    it('отдаёт относительный путь', async () => {
      shifts.findOne.mockResolvedValue({
        id: 1,
        checkinPhoto: '2026/08/17/a.jpg',
      });

      await expect(service.photoPathOf(1)).resolves.toBe('2026/08/17/a.jpg');
    });

    it('для несуществующей смены — null', async () => {
      shifts.findOne.mockResolvedValue(null);

      await expect(service.photoPathOf(999)).resolves.toBeNull();
    });
  });
});
