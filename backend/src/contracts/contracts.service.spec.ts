import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { ContractsService } from './contracts.service';
import { EmploymentContract } from './entities/employment-contract.entity';

// «Сегодня» приходит аргументом во все методы сервиса, поэтому тесты не подменяют
// таймеры: момент 12:00 UTC 17 августа — это 18:00 того же дня в Бишкеке.
const NOW = new Date('2026-08-17T12:00:00Z');

const account = (overrides: Partial<Account> = {}): Account =>
  ({
    id: 1,
    username: 'ivanov',
    fullName: 'Иван Иванов',
    pin: '20910200300383',
    position: 'Специалист',
    pssiName: 'Центральный аппарат',
    isActive: true,
    telegramUsername: null,
    ...overrides,
  }) as Account;

const row = (overrides: Partial<EmploymentContract> = {}): EmploymentContract =>
  ({
    id: 10,
    accountId: 1,
    number: 'К-1',
    startDate: '2026-06-01',
    endDate: '2026-08-31',
    terminatedOn: null,
    terminationReason: null,
    note: null,
    lastNotifiedDaysLeft: null,
    createdByUserId: 5,
    createdAt: new Date('2026-06-01T00:00:00Z'),
    account: account(),
    ...overrides,
  }) as EmploymentContract;

describe('ContractsService', () => {
  let service: ContractsService;

  const contractsRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    create: jest.fn((data: Partial<EmploymentContract>) => data),
    manager: { transaction: jest.fn() },
  };

  // Репозитории, которые получает колбэк транзакции.
  const txContracts = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((data: Partial<EmploymentContract>) => data),
  };
  const txAccounts = { findOne: jest.fn() };

  const accountsService = { findByLoginUsername: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    txAccounts.findOne.mockResolvedValue(account());
    txContracts.find.mockResolvedValue([]);
    txContracts.save.mockImplementation((data: EmploymentContract) =>
      Promise.resolve({ id: 10, ...data }),
    );
    contractsRepo.manager.transaction.mockImplementation(
      (callback: (manager: unknown) => unknown) =>
        callback({
          getRepository: (entity: unknown) =>
            entity === Account ? txAccounts : txContracts,
        }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractsService,
        {
          provide: getRepositoryToken(EmploymentContract),
          useValue: contractsRepo,
        },
        { provide: AccountsService, useValue: accountsService },
      ],
    }).compile();
    service = module.get(ContractsService);
  });

  describe('findAll', () => {
    it('should_fill_employee_fields_from_the_account_not_from_the_contract', async () => {
      contractsRepo.find.mockResolvedValue([row()]);

      const [view] = await service.findAll(NOW);

      expect(view).toMatchObject({
        fullName: 'Иван Иванов',
        pin: '20910200300383',
        position: 'Специалист',
        pssiName: 'Центральный аппарат',
        isAccountActive: true,
      });
    });

    it('should_derive_status_and_days_left_without_a_stored_column', async () => {
      contractsRepo.find.mockResolvedValue([
        row({ id: 1, endDate: '2026-08-16' }),
        row({ id: 2, endDate: '2026-08-17' }),
        row({ id: 3, endDate: '2026-09-10' }),
        row({ id: 4, endDate: '2026-12-31' }),
      ]);

      const views = await service.findAll(NOW);

      expect(views.map((view) => [view.status, view.daysLeft])).toEqual([
        ['expired', -1],
        ['expiring', 0],
        ['expiring', 24],
        ['active', 136],
      ]);
    });

    it('should_keep_contracts_of_deactivated_accounts_visible_but_flagged', async () => {
      contractsRepo.find.mockResolvedValue([
        row({ account: account({ isActive: false }) }),
      ]);

      const [view] = await service.findAll(NOW);

      expect(view.isAccountActive).toBe(false);
    });
  });

  describe('create', () => {
    it('should_store_the_period_for_the_selected_employee', async () => {
      contractsRepo.findOne.mockResolvedValue(row());

      await service.create(
        {
          accountId: 1,
          startDate: '2026-09-01',
          endDate: '2026-11-30',
          number: 'К-2',
        },
        5,
        NOW,
      );

      expect(txContracts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 1,
          startDate: '2026-09-01',
          endDate: '2026-11-30',
          number: 'К-2',
          createdByUserId: 5,
          lastNotifiedDaysLeft: null,
        }),
      );
    });

    it('should_reject_an_end_date_before_the_start_date', async () => {
      await expect(
        service.create(
          { accountId: 1, startDate: '2026-09-01', endDate: '2026-08-01' },
          5,
          NOW,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txContracts.save).not.toHaveBeenCalled();
    });

    it('should_reject_a_period_overlapping_an_existing_contract', async () => {
      txContracts.find.mockResolvedValue([row()]);

      await expect(
        service.create(
          { accountId: 1, startDate: '2026-08-31', endDate: '2026-11-30' },
          5,
          NOW,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_accept_a_contract_starting_the_day_after_the_previous_one_ends', async () => {
      txContracts.find.mockResolvedValue([row()]);
      contractsRepo.findOne.mockResolvedValue(row({ id: 11 }));

      await expect(
        service.create(
          { accountId: 1, startDate: '2026-09-01', endDate: '2026-11-30' },
          5,
          NOW,
        ),
      ).resolves.toMatchObject({ id: 11 });
    });

    it('should_free_the_remainder_of_a_contract_terminated_early', async () => {
      txContracts.find.mockResolvedValue([row({ terminatedOn: '2026-07-15' })]);
      contractsRepo.findOne.mockResolvedValue(row({ id: 12 }));

      await expect(
        service.create(
          { accountId: 1, startDate: '2026-07-16', endDate: '2026-10-16' },
          5,
          NOW,
        ),
      ).resolves.toMatchObject({ id: 12 });
    });

    it('should_lock_the_employee_row_so_two_simultaneous_submits_cannot_both_pass', async () => {
      contractsRepo.findOne.mockResolvedValue(row());

      await service.create(
        { accountId: 1, startDate: '2026-09-01', endDate: '2026-11-30' },
        5,
        NOW,
      );

      expect(txAccounts.findOne).toHaveBeenCalledWith({
        where: { id: 1 },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('should_refuse_a_contract_for_an_employee_that_does_not_exist', async () => {
      txAccounts.findOne.mockResolvedValue(null);

      await expect(
        service.create(
          { accountId: 99, startDate: '2026-09-01', endDate: '2026-11-30' },
          5,
          NOW,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('should_reset_the_reminder_memory_when_the_period_moves', async () => {
      txContracts.findOne.mockResolvedValue(
        row({ lastNotifiedDaysLeft: 1, endDate: '2026-08-18' }),
      );
      contractsRepo.findOne.mockResolvedValue(row());

      await service.update(10, { endDate: '2026-11-30' }, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({
          endDate: '2026-11-30',
          lastNotifiedDaysLeft: null,
        }),
      );
    });

    it('should_keep_the_reminder_memory_when_only_the_note_changes', async () => {
      txContracts.findOne.mockResolvedValue(row({ lastNotifiedDaysLeft: 7 }));
      contractsRepo.findOne.mockResolvedValue(row());

      await service.update(10, { note: 'Продлить по итогам аттестации' }, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({ lastNotifiedDaysLeft: 7 }),
      );
    });

    it('should_ignore_the_contract_being_edited_when_checking_overlaps', async () => {
      txContracts.findOne.mockResolvedValue(row());
      txContracts.find.mockResolvedValue([row()]);
      contractsRepo.findOne.mockResolvedValue(row());

      await expect(
        service.update(10, { endDate: '2026-09-30' }, NOW),
      ).resolves.toBeDefined();
    });

    it('should_reject_an_unknown_contract', async () => {
      txContracts.findOne.mockResolvedValue(null);

      await expect(
        service.update(404, { endDate: '2026-09-30' }, NOW),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('terminate', () => {
    it('should_record_the_date_and_keep_the_row', async () => {
      contractsRepo.findOne
        .mockResolvedValueOnce(row())
        .mockResolvedValueOnce(row({ terminatedOn: '2026-07-15' }));

      const view = await service.terminate(
        10,
        { terminatedOn: '2026-07-15', terminationReason: 'По соглашению' },
        NOW,
      );

      expect(contractsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          terminatedOn: '2026-07-15',
          terminationReason: 'По соглашению',
        }),
      );
      expect(view.status).toBe('terminated');
    });

    it('should_reject_a_termination_before_the_contract_started', async () => {
      contractsRepo.findOne.mockResolvedValue(row());

      await expect(
        service.terminate(10, { terminatedOn: '2026-05-01' }, NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('should_report_a_missing_contract_instead_of_succeeding_silently', async () => {
      contractsRepo.delete.mockResolvedValue({ affected: 0 });

      await expect(service.remove(404)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findMine', () => {
    it('should_return_the_latest_contract_of_the_logged_in_employee', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(account());
      contractsRepo.find.mockResolvedValue([
        row({ id: 2, endDate: '2026-11-30' }),
        row({ id: 1, endDate: '2026-08-31' }),
      ]);

      await expect(service.findMine('ivanov', NOW)).resolves.toMatchObject({
        id: 2,
      });
    });

    it('should_return_null_when_the_login_has_no_linked_account', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(null);

      await expect(service.findMine('admin', NOW)).resolves.toBeNull();
      expect(contractsRepo.find).not.toHaveBeenCalled();
    });

    it('should_return_null_when_the_employee_has_no_contracts', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(account());
      contractsRepo.find.mockResolvedValue([]);

      await expect(service.findMine('ivanov', NOW)).resolves.toBeNull();
    });

    it('should_prefer_a_live_contract_over_one_terminated_with_a_later_planned_end', async () => {
      // Расторгнутый досрочно сохраняет прежнюю плановую дату, и она может быть
      // позже конца нового. Сортировка по плановому endDate показала бы человеку
      // «Расторгнут» при живом контракте.
      accountsService.findByLoginUsername.mockResolvedValue(account());
      contractsRepo.find.mockResolvedValue([
        row({ id: 1, endDate: '2026-12-31', terminatedOn: '2026-07-15' }),
        row({ id: 2, startDate: '2026-07-16', endDate: '2026-11-30' }),
      ]);

      await expect(service.findMine('ivanov', NOW)).resolves.toMatchObject({
        id: 2,
        status: 'active',
      });
    });

    it('should_still_show_an_expired_contract_so_the_employee_knows_to_go_to_hr', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(account());
      contractsRepo.find.mockResolvedValue([row({ endDate: '2026-08-10' })]);

      await expect(service.findMine('ivanov', NOW)).resolves.toMatchObject({
        status: 'expired',
      });
    });
  });
});
