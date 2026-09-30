import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { RolesService } from '../roles/roles.service';
import { DailyReport } from './entities/daily-report.entity';
import { KpdService } from './kpd.service';

const LONG_ENOUGH = 'Разобрал заявки по контрактам и созвонился с районом';

const account = (over: Partial<Account> = {}): Account =>
  ({
    id: 7,
    username: 'ivanov',
    fullName: 'Иван Иванов',
    isActive: true,
    telegramChatId: '100',
    telegramUsername: null,
    language: 'ru',
    ...over,
  }) as Account;

describe('KpdService', () => {
  let service: KpdService;
  let reports: Record<string, jest.Mock>;
  let accounts: Record<string, jest.Mock>;
  let insertQb: Record<string, jest.Mock>;
  let selectQb: Record<string, jest.Mock>;
  const accountsService = { findByLoginUsername: jest.fn() };
  const rolesService = { roleCodesWithoutKpd: jest.fn() };

  beforeEach(async () => {
    insertQb = {
      insert: jest.fn(() => insertQb),
      into: jest.fn(() => insertQb),
      values: jest.fn(() => insertQb),
      orUpdate: jest.fn(() => insertQb),
      execute: jest.fn().mockResolvedValue({}),
    };
    selectQb = {
      where: jest.fn(() => selectQb),
      andWhere: jest.fn(() => selectQb),
      getMany: jest.fn().mockResolvedValue([]),
    };
    reports = {
      findOneBy: jest.fn().mockResolvedValue(null),
      findOneByOrFail: jest.fn(),
      save: jest.fn((row: unknown) => Promise.resolve(row)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(() => insertQb),
    };
    accounts = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => selectQb),
    };
    accountsService.findByLoginUsername.mockReset();
    rolesService.roleCodesWithoutKpd.mockReset();
    rolesService.roleCodesWithoutKpd.mockResolvedValue([]);

    const module = await Test.createTestingModule({
      providers: [
        KpdService,
        { provide: getRepositoryToken(DailyReport), useValue: reports },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: AccountsService, useValue: accountsService },
        { provide: RolesService, useValue: rolesService },
      ],
    }).compile();

    service = module.get(KpdService);
  });

  describe('saveReport', () => {
    it('пишет КПД за сегодня, когда день не указан', async () => {
      reports.findOneByOrFail.mockResolvedValue({ id: 1 });

      await service.saveReport({ account: account(), report: LONG_ENOUGH });

      const [values] = insertQb.values.mock.calls[0] as [
        { workDate: string; report: string },
      ];
      expect(values.workDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(values.report).toBe(LONG_ENOUGH);
    });

    // Один КПД в день держит уникальный индекс, а не проверка в коде: двойное
    // нажатие успевает прислать два запроса, и второй обязан переписать первый,
    // а не упасть с ошибкой уникальности.
    it('повтор за тот же день переписывает запись, а не падает', async () => {
      reports.findOneByOrFail.mockResolvedValue({ id: 1 });

      await service.saveReport({
        account: account(),
        day: '2026-09-01',
        report: LONG_ENOUGH,
      });

      expect(insertQb.orUpdate).toHaveBeenCalledWith(
        ['report', 'reportFormat'],
        ['accountId', 'workDate'],
      );
    });

    it('за будущий день писать нечего', async () => {
      await expect(
        service.saveReport({
          account: account(),
          day: '2099-01-01',
          report: LONG_ENOUGH,
        }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(insertQb.execute).not.toHaveBeenCalled();
    });

    // «Ок» вместо отчёта обесценивает всю затею, и отказ должен приходить до
    // записи, а не после.
    it('слишком короткий текст не сохраняется', async () => {
      await expect(
        service.saveReport({ account: account(), report: 'ок' }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(insertQb.execute).not.toHaveBeenCalled();
    });
  });

  describe('updateReport', () => {
    it('правка администратора помечает запись', async () => {
      reports.findOneBy.mockResolvedValue({
        id: 4,
        report: 'старый текст',
        reportFormat: 'text',
        editedByAdmin: false,
      });

      const saved = (await service.updateReport(4, {
        report: LONG_ENOUGH,
      })) as unknown as { report: string; editedByAdmin: boolean };

      expect(saved.report).toBe(LONG_ENOUGH);
      expect(saved.editedByAdmin).toBe(true);
    });

    it('несуществующая запись — 404, а не молчание', async () => {
      reports.findOneBy.mockResolvedValue(null);

      await expect(
        service.updateReport(404, { report: LONG_ENOUGH }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('удаление несуществующей записи отвечает 404', async () => {
    reports.delete.mockResolvedValue({ affected: 0 });

    await expect(service.deleteReport(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // Этим путём свой КПД открывают и сайт, и Mini App — обоим он обязан
  // отказать одинаково.
  describe('resolveAccountByLogin', () => {
    it('отключённого сотрудника не пускает', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(
        account({ isActive: false }),
      );

      await expect(
        service.resolveAccountByLogin('anna'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('логин без карточки сотрудника не пускает', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(null);

      await expect(
        service.resolveAccountByLogin('admin'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('accountsWithoutReportToday', () => {
    it('без освобождённых ролей лишнего условия не добавляет', async () => {
      await service.accountsWithoutReportToday();

      const conditions = (selectQb.andWhere.mock.calls as unknown[][]).map(
        (call) => String(call[0]),
      );
      expect(conditions.some((sql) => sql.includes('"user"'))).toBe(false);
      // Отбор «сегодня не написал» идёт в базе, а не в памяти.
      expect(conditions.some((sql) => sql.includes('daily_report'))).toBe(true);
    });

    it('исключает тех, чья роль КПД не сдаёт', async () => {
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);

      await service.accountsWithoutReportToday();

      const exclusion = (selectQb.andWhere.mock.calls as unknown[][])
        .map((call) => String(call[0]))
        .find((sql) => sql.includes('"user"'));
      expect(exclusion).toContain('NOT EXISTS');
      // Роль лежит на логине, а логин выводится из Telegram-хэндла, иначе из
      // Instagram — та же формула, что и при заведении логина.
      expect(exclusion).toContain('telegramUsername');
    });
  });

  // Кнопка меню нужна каждому, у кого есть привязка, — включая тех, кто КПД уже
  // написал: отбор «кому напомнить» здесь не годится.
  describe('linkedTelegramChats', () => {
    it('отдаёт все живые привязки с языком карточки', async () => {
      accounts.find.mockResolvedValue([
        { telegramChatId: '100', language: 'ru' },
        { telegramChatId: '200', language: 'ky' },
      ]);

      const chats = await service.linkedTelegramChats();

      expect(chats).toEqual([
        { chatId: '100', language: 'ru' },
        { chatId: '200', language: 'ky' },
      ]);
      const [options] = accounts.find.mock.calls[0] as [
        { where: { isActive: boolean } },
      ];
      expect(options.where.isActive).toBe(true);
    });

    it('уволенных и непривязанных не отдаёт', async () => {
      accounts.find.mockResolvedValue([]);

      await expect(service.linkedTelegramChats()).resolves.toEqual([]);
    });
  });
});
