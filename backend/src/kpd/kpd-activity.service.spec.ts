import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { RolesService } from '../roles/roles.service';
import { DailyReport } from './entities/daily-report.entity';
import { KpdActivityService } from './kpd-activity.service';

const DAY = '2026-07-06';

const staff = (over: Partial<Account> = {}): Account =>
  ({
    id: 7,
    username: 'ivanov',
    fullName: 'Иван Иванов',
    pssiName: 'Центральный аппарат',
    isActive: true,
    telegramChatId: '100',
    telegramUsername: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    secondedTo: null,
    secondedFrom: null,
    secondedUntil: null,
    ...over,
  }) as Account;

const report = (over: Partial<DailyReport> = {}): DailyReport =>
  ({
    id: 1,
    accountId: 7,
    workDate: DAY,
    report: 'Разобрал заявки',
    reportFormat: 'text',
    editedByAdmin: false,
    createdAt: new Date(),
    ...over,
  }) as DailyReport;

describe('KpdActivityService', () => {
  let service: KpdActivityService;
  let reports: Record<string, jest.Mock>;
  let accounts: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let qb: Record<string, jest.Mock>;
  const rolesService = { roleCodesWithoutKpd: jest.fn() };

  beforeEach(async () => {
    qb = {
      select: jest.fn(() => qb),
      addSelect: jest.fn(() => qb),
      where: jest.fn(() => qb),
      andWhere: jest.fn(() => qb),
      groupBy: jest.fn(() => qb),
      getRawMany: jest.fn().mockResolvedValue([]),
    };
    reports = {
      find: jest.fn().mockResolvedValue([]),
      findOneBy: jest.fn().mockResolvedValue(null),
      findOneByOrFail: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };
    accounts = {
      find: jest.fn().mockResolvedValue([]),
      findOneByOrFail: jest.fn(),
      query: jest.fn().mockResolvedValue([]),
    };
    users = { find: jest.fn().mockResolvedValue([]) };
    rolesService.roleCodesWithoutKpd.mockReset();
    rolesService.roleCodesWithoutKpd.mockResolvedValue([]);

    const module = await Test.createTestingModule({
      providers: [
        KpdActivityService,
        { provide: getRepositoryToken(DailyReport), useValue: reports },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: getRepositoryToken(User), useValue: users },
        { provide: RolesService, useValue: rolesService },
      ],
    }).compile();

    service = module.get(KpdActivityService);
  });

  describe('dayReport', () => {
    it.each([
      ['2026-07-06', '2026-07-06', true],
      ['2026-07-01', null, true],
      ['2026-07-07', null, false],
      ['2026-07-01', '2026-07-05', false],
    ])(
      'сохраняет оба района на дату КПД: %s — %s',
      async (from, until, active) => {
        accounts.find.mockResolvedValue([
          staff({
            pssiName: 'ПССИ Свердловского района',
            secondedTo: 'Центральный аппарат',
            secondedFrom: from,
            secondedUntil: until,
          }),
        ]);
        reports.find.mockResolvedValue([report()]);
        const result = await service.dayReport(DAY);
        expect(result.entries).toHaveLength(1);
        expect(result.entries[0]).toMatchObject({
          accountId: 7,
          pssiName: active
            ? 'Центральный аппарат'
            : 'ПССИ Свердловского района',
          homePssiName: 'ПССИ Свердловского района',
          secondedTo: active ? 'Центральный аппарат' : null,
        });
      },
    );

    it('передаёт командировку и для не сдавшего КПД, не создавая вторую строку', async () => {
      accounts.find.mockResolvedValue([
        staff({
          secondedTo: 'ПССИ Нарын',
          secondedFrom: DAY,
        }),
      ]);
      const result = await service.dayReport(DAY);
      expect(result.missing).toHaveLength(1);
      expect(result.missing[0]).toMatchObject({
        pssiName: 'ПССИ Нарын',
        homePssiName: 'Центральный аппарат',
        secondedTo: 'ПССИ Нарын',
      });
    });

    it('делит команду на написавших и не написавших', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, fullName: 'Иван Иванов' }),
        staff({ id: 8, fullName: 'Айгуль Токтосунова', username: 'aigul' }),
      ]);
      reports.find.mockResolvedValue([report({ accountId: 7 })]);

      const result = await service.dayReport(DAY);

      expect(result.entries.map((entry) => entry.accountId)).toEqual([7]);
      expect(result.missing.map((person) => person.accountId)).toEqual([8]);
    });

    // По алфавиту, а не по времени: времени больше нет, а искать человека
    // глазами в списке из полусотни карточек иначе нечем.
    it('написавшие идут по алфавиту', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7, fullName: 'Яков Яковлев' }),
        staff({ id: 8, fullName: 'Айгуль Токтосунова', username: 'aigul' }),
      ]);
      reports.find.mockResolvedValue([
        report({ id: 1, accountId: 7 }),
        report({ id: 2, accountId: 8 }),
      ]);

      const result = await service.dayReport(DAY);

      expect(result.entries.map((entry) => entry.fullName)).toEqual([
        'Айгуль Токтосунова',
        'Яков Яковлев',
      ]);
    });

    // Решение владельца (30.09): кто КПД не сдаёт по роли, того в списке
    // «КПД нет» не видно вовсе — его молчание не недоработка.
    it('роль без КПД в список не написавших не попадает', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7 }),
        staff({ id: 8, username: 'driver' }),
      ]);
      users.find.mockResolvedValue([{ username: 'driver' }]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);

      const result = await service.dayReport(DAY);

      expect(result.missing.map((person) => person.accountId)).toEqual([7]);
    });

    // Написал — его КПД в ленте, даже если сдавать был не обязан.
    it('КПД роли без обязанности в ленте остаётся', async () => {
      accounts.find.mockResolvedValue([staff({ id: 8, username: 'driver' })]);
      users.find.mockResolvedValue([{ username: 'driver' }]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);
      reports.find.mockResolvedValue([report({ id: 1, accountId: 8 })]);

      const result = await service.dayReport(DAY);

      expect(result.entries.map((entry) => entry.accountId)).toEqual([8]);
      expect(result.missing).toEqual([]);
    });

    // Строка уволенного остаётся в базе, но в ленте живых людей ей не место.
    it('КПД отключённого сотрудника в ленту не попадает', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 })]);
      reports.find.mockResolvedValue([
        report({ id: 1, accountId: 7 }),
        report({ id: 2, accountId: 99 }),
      ]);

      const result = await service.dayReport(DAY);

      expect(result.entries.map((entry) => entry.accountId)).toEqual([7]);
    });
  });

  describe('daysOfMonth', () => {
    it('считает написавших и недостачу', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 }), staff({ id: 8 })]);
      qb.getRawMany.mockResolvedValue([{ date: DAY, reports: 1 }]);

      const days = await service.daysOfMonth('2026-07');
      const monday = days.find((slot) => slot.date === DAY);

      expect(monday).toEqual({
        date: DAY,
        reports: 1,
        missing: 1,
        isWeekend: false,
      });
    });

    // Иначе водитель каждый день показывал бы недостачу, которой нет.
    it('роль без КПД в знаменатель не входит', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7 }),
        staff({ id: 8, username: 'driver' }),
      ]);
      users.find.mockResolvedValue([{ username: 'driver' }]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);
      qb.getRawMany.mockResolvedValue([{ date: DAY, reports: 0 }]);

      const days = await service.daysOfMonth('2026-07');

      expect(days.find((slot) => slot.date === DAY)?.missing).toBe(1);
    });

    // Отчёт замдиректора не закрывает пропуск сотрудника: иначе у дня было
    // бы «не сдали 0», а в списке под ним — человек.
    it('КПД освобождённого не уменьшает недостачу обязанных', async () => {
      accounts.find.mockResolvedValue([
        staff({ id: 7 }),
        staff({ id: 8, username: 'zam' }),
      ]);
      users.find.mockResolvedValue([{ username: 'zam' }]);
      rolesService.roleCodesWithoutKpd.mockResolvedValue([
        'zamestitel_direktora',
      ]);
      qb.getRawMany
        .mockResolvedValueOnce([{ date: DAY, reports: 1 }])
        .mockResolvedValueOnce([]);

      const days = await service.daysOfMonth('2026-07');
      const monday = days.find((slot) => slot.date === DAY);

      expect(monday?.reports).toBe(1);
      expect(monday?.missing).toBe(1);
    });

    it('дни будущего не отдаются', async () => {
      accounts.find.mockResolvedValue([staff()]);

      const days = await service.daysOfMonth('2099-01');

      expect(days).toEqual([]);
    });
  });

  describe('свои дни', () => {
    it('день без записи помечен как пропущенный', async () => {
      reports.find.mockResolvedValue([{ workDate: DAY }]);

      const days = await service.ownDays(7, '2026-07');

      expect(days.find((slot) => slot.date === DAY)?.state).toBe('reported');
      expect(days.find((slot) => slot.date === '2026-07-07')?.state).toBe(
        'missing',
      );
    });

    // День без КПД — нормальное состояние, а не ошибка запроса: интерфейсу надо
    // отрисовать форму, а не экран отказа.
    it('свой день без записи отдаётся пустым, а не ошибкой', async () => {
      reports.findOneBy.mockResolvedValue(null);

      expect(await service.ownDay({ id: 7, position: null }, DAY)).toEqual({
        day: DAY,
        report: null,
        reportFormat: 'text',
        editedByAdmin: false,
        mode: 'text',
      });
    });

    // Интерфейс по `mode` выбирает: форма текста или карточка выездов.
    it('судисполнителю отдаёт режим видео', async () => {
      const day = await service.ownDay(
        { id: 7, position: 'Улук сот аткаруучу' },
        DAY,
      );

      expect(day.mode).toBe('video');
      expect(reports.findOneBy).toHaveBeenCalledWith({
        accountId: 7,
        workDate: DAY,
      });
    });
  });

  describe('monthSummary', () => {
    it('не выдаёт будущую командировку за работу принимающему району в текущем месяце', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-06T06:00:00Z'));
      try {
        accounts.find.mockResolvedValue([
          staff({
            secondedTo: 'ПССИ Нарын',
            secondedFrom: '2026-07-10',
            secondedUntil: '2026-07-20',
          }),
        ]);
        const { rows } = await service.monthSummary('2026-07');
        expect(rows[0].secondedTo).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it.each([
      ['2026-07-10', '2026-07-20', true],
      ['2026-06-01', '2026-07-01', true],
      ['2026-07-31', null, true],
      ['2026-08-01', null, false],
      ['2026-06-01', '2026-06-30', false],
      ['2026-07-20', '2026-07-10', false],
    ])(
      'учитывает пересечение командировки %s — %s с месяцем',
      async (from, until, active) => {
        accounts.find.mockResolvedValue([
          staff({
            pssiName: 'ПССИ Свердловского района',
            secondedTo: 'Центральный аппарат',
            secondedFrom: from,
            secondedUntil: until,
          }),
        ]);
        qb.getRawMany.mockResolvedValue([{ accountId: 7, reports: 12 }]);
        const result = await service.monthSummary('2026-07');
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0]).toMatchObject({
          homePssiName: 'ПССИ Свердловского района',
          secondedTo: active ? 'Центральный аппарат' : null,
          reports: 12,
        });
      },
    );

    it('считает дни с КПД по сотрудникам', async () => {
      accounts.find.mockResolvedValue([staff({ id: 7 }), staff({ id: 8 })]);
      qb.getRawMany.mockResolvedValue([{ accountId: 7, reports: 12 }]);

      const { rows } = await service.monthSummary('2026-07');

      expect(rows.map((row) => row.reports)).toEqual([12, 0]);
    });
  });
});
