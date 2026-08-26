import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ContractsService } from './contracts.service';
import { ContractExtension } from './entities/contract-extension.entity';
import { EmploymentContract } from './entities/employment-contract.entity';

// «Сегодня» приходит аргументом во все методы сервиса, поэтому тесты не подменяют
// таймеры: момент 12:00 UTC 17 августа — это 18:00 того же дня в Бишкеке.
const NOW = new Date('2026-08-17T12:00:00Z');

const row = (overrides: Partial<EmploymentContract> = {}): EmploymentContract =>
  ({
    id: 10,
    fullName: 'Иван Иванов',
    pin: '20910200300383',
    position: 'Специалист',
    district: 'Центральный аппарат',
    number: 'К-1',
    startDate: '2026-06-01',
    endDate: '2026-08-31',
    terminatedOn: null,
    terminationReason: null,
    note: null,
    hrNotifiedDaysLeft: null,
    createdByUserId: 5,
    // Связь грузится явно (relations в findAll и viewOf), поэтому в фикстуре
    // она есть всегда: `undefined` здесь означал бы забытый relations, а не
    // «продлений не было».
    extensions: [],
    createdAt: new Date('2026-06-01T00:00:00Z'),
    ...overrides,
  }) as EmploymentContract;

const dto = (overrides: Record<string, unknown> = {}) => ({
  fullName: 'Пётр Петров',
  pin: '20910200300383',
  position: 'Бухгалтер',
  district: 'Ленинский район',
  startDate: '2026-09-01',
  endDate: '2026-11-30',
  ...overrides,
});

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
  const txQuery = jest.fn().mockResolvedValue(undefined);

  const txContracts = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((data: Partial<EmploymentContract>) => data),
  };

  const txExtensions = { insert: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    txContracts.find.mockResolvedValue([]);
    txContracts.save.mockImplementation((data: EmploymentContract) =>
      Promise.resolve({ id: 10, ...data }),
    );
    contractsRepo.manager.transaction.mockImplementation(
      (callback: (manager: unknown) => unknown) =>
        callback({
          // Репозиторий выдаётся по сущности: продление пишет в свою таблицу,
          // и общий мок скрыл бы перепутанные вызовы.
          getRepository: (entity: unknown) =>
            entity === ContractExtension ? txExtensions : txContracts,
          query: txQuery,
        }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractsService,
        {
          provide: getRepositoryToken(EmploymentContract),
          useValue: contractsRepo,
        },
      ],
    }).compile();
    service = module.get(ContractsService);
  });

  describe('findAll', () => {
    it('should_return_the_person_data_stored_on_the_contract_itself', async () => {
      contractsRepo.find.mockResolvedValue([row()]);

      const [view] = await service.findAll(NOW);

      expect(view).toMatchObject({
        fullName: 'Иван Иванов',
        pin: '20910200300383',
        position: 'Специалист',
        district: 'Центральный аппарат',
      });
    });

    it('should_keep_a_row_imported_without_pin_and_district', async () => {
      // Кадровый список 2026 года не содержит ни ПИНа, ни района — такие строки
      // обязаны читаться, а не отваливаться.
      contractsRepo.find.mockResolvedValue([
        row({ pin: null, district: null }),
      ]);

      const [view] = await service.findAll(NOW);

      expect(view.pin).toBeNull();
      expect(view.district).toBeNull();
      expect(view.fullName).toBe('Иван Иванов');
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
  });

  describe('create', () => {
    it('should_store_the_period_for_the_selected_employee', async () => {
      contractsRepo.findOne.mockResolvedValue(row());

      await service.create(dto({ number: 'К-2' }), 5, NOW);

      expect(txContracts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Пётр Петров',
          pin: '20910200300383',
          position: 'Бухгалтер',
          district: 'Ленинский район',
          startDate: '2026-09-01',
          endDate: '2026-11-30',
          number: 'К-2',
          createdByUserId: 5,
          hrNotifiedDaysLeft: null,
        }),
      );
    });

    it('should_not_compare_periods_when_the_pin_is_empty', async () => {
      // 27 строк, перенесённых из кадрового списка, ПИНа не имеют. Считать их
      // контрактами «одного человека с пустым ПИНом» значит запретить завести
      // второго такого же — а это ровно то, чем список и заполнен.
      txContracts.find.mockResolvedValue([row({ pin: null })]);
      contractsRepo.findOne.mockResolvedValue(row({ id: 13, pin: null }));

      await expect(
        service.create(
          {
            ...dto({ startDate: '2026-06-01', endDate: '2026-08-31' }),
            pin: '',
          },
          5,
          NOW,
        ),
      ).resolves.toMatchObject({ id: 13 });
      // Ни поиска соседей, ни замка: запирать «пустоту» значило бы выстроить
      // все такие строки в одну очередь.
      expect(txContracts.find).not.toHaveBeenCalled();
      expect(txQuery).not.toHaveBeenCalled();
    });

    it('should_take_a_shared_lock_on_the_pin_before_checking', async () => {
      // Без общего замка два одновременных сохранения оба прочитали бы
      // «пересечений нет»: незакоммиченную строку соседа транзакция не видит.
      contractsRepo.findOne.mockResolvedValue(row());

      await service.create(dto(), 5, NOW);

      expect(txQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        ['20910200300383'],
      );
    });

    it('should_reject_an_end_date_before_the_start_date', async () => {
      await expect(
        service.create(
          dto({ startDate: '2026-09-01', endDate: '2026-08-01' }),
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
          dto({ startDate: '2026-08-31', endDate: '2026-11-30' }),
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
          dto({ startDate: '2026-09-01', endDate: '2026-11-30' }),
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
          dto({ startDate: '2026-07-16', endDate: '2026-10-16' }),
          5,
          NOW,
        ),
      ).resolves.toMatchObject({ id: 12 });
    });

    it('should_reset_the_reminder_memory_when_the_period_moves', async () => {
      txContracts.findOne.mockResolvedValue(
        row({ hrNotifiedDaysLeft: 5, endDate: '2026-08-18' }),
      );
      contractsRepo.findOne.mockResolvedValue(row());

      await service.update(10, { endDate: '2026-11-30' }, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({
          endDate: '2026-11-30',
          hrNotifiedDaysLeft: null,
        }),
      );
    });

    it('should_keep_the_reminder_memory_when_only_the_note_changes', async () => {
      txContracts.findOne.mockResolvedValue(row({ hrNotifiedDaysLeft: 7 }));
      contractsRepo.findOne.mockResolvedValue(row());

      await service.update(10, { note: 'Продлить по итогам аттестации' }, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({ hrNotifiedDaysLeft: 7 }),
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

  describe('extend', () => {
    const extendDto = { newEndDate: '2026-11-30' };

    it('should_move_the_end_date_instead_of_creating_a_second_contract', async () => {
      txContracts.findOne.mockResolvedValue(row());
      contractsRepo.findOne.mockResolvedValue(row({ endDate: '2026-11-30' }));

      await service.extend(10, extendDto, 7, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 10, endDate: '2026-11-30' }),
      );
      // Второй контракт не появляется — в этом вся суть правки.
      expect(txContracts.create).not.toHaveBeenCalled();
    });

    it('should_record_the_previous_end_date_in_the_history', async () => {
      txContracts.findOne.mockResolvedValue(row({ endDate: '2026-08-31' }));
      contractsRepo.findOne.mockResolvedValue(row({ endDate: '2026-11-30' }));

      await service.extend(10, { ...extendDto, number: 'ДС-1' }, 7, NOW);

      expect(txExtensions.insert).toHaveBeenCalledWith({
        contractId: 10,
        previousEndDate: '2026-08-31',
        newEndDate: '2026-11-30',
        number: 'ДС-1',
        note: null,
        extendedByUserId: 7,
      });
    });

    // Контракту, которому оставался день, записан порог 5. Без сброса ни один
    // следующий порог не окажется меньше, и предупреждения по новому сроку не
    // будет вовсе.
    it('should_reset_the_hr_reminder_so_the_new_term_is_announced_again', async () => {
      txContracts.findOne.mockResolvedValue(row({ hrNotifiedDaysLeft: 5 }));
      contractsRepo.findOne.mockResolvedValue(row());

      await service.extend(10, extendDto, 7, NOW);

      expect(txContracts.save).toHaveBeenCalledWith(
        expect.objectContaining({ hrNotifiedDaysLeft: null }),
      );
    });

    // Просроченный контракт — главный повод продлевать: до правки он оставался
    // просроченным навсегда.
    it('should_extend_an_expired_contract_and_take_it_out_of_the_overdue_state', async () => {
      txContracts.findOne.mockResolvedValue(row({ endDate: '2026-07-01' }));
      contractsRepo.findOne.mockResolvedValue(row({ endDate: '2026-11-30' }));

      const view = await service.extend(10, extendDto, 7, NOW);

      expect(view.status).toBe('active');
      expect(view.daysLeft).toBeGreaterThan(0);
    });

    // Продление — единственный момент, когда кадровик и так возвращается к
    // строке. Строки из кадрового списка пришли без ПИНа и района, а именно ПИН
    // связывает контракты одного человека: без него проверка пересечений не
    // работает вовсе.
    it('should_refuse_to_extend_a_contract_with_missing_required_fields', async () => {
      txContracts.findOne.mockResolvedValue(row({ pin: null, district: null }));

      await expect(service.extend(10, extendDto, 7, NOW)).rejects.toThrow(
        /не хватает ПИН, район/,
      );
      expect(txExtensions.insert).not.toHaveBeenCalled();
    });

    it('should_treat_a_blank_string_as_a_missing_field', async () => {
      txContracts.findOne.mockResolvedValue(row({ district: '   ' }));

      await expect(
        service.extend(10, extendDto, 7, NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_refuse_to_extend_a_terminated_contract', async () => {
      txContracts.findOne.mockResolvedValue(
        row({ terminatedOn: '2026-07-15' }),
      );

      await expect(
        service.extend(10, extendDto, 7, NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txExtensions.insert).not.toHaveBeenCalled();
    });

    // Сокращение срока — это правка контракта. Пропустив его сюда, история
    // «продлений» хранила бы сокращения.
    it('should_refuse_a_new_end_date_that_is_not_later_than_the_current_one', async () => {
      txContracts.findOne.mockResolvedValue(row({ endDate: '2026-08-31' }));

      await expect(
        service.extend(10, { newEndDate: '2026-08-31' }, 7, NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txExtensions.insert).not.toHaveBeenCalled();
    });

    it('should_refuse_when_the_new_term_overlaps_another_contract_of_the_same_pin', async () => {
      txContracts.findOne.mockResolvedValue(row());
      txContracts.find.mockResolvedValue([
        row({ id: 11, startDate: '2026-10-01', endDate: '2026-12-31' }),
      ]);

      await expect(
        service.extend(10, extendDto, 7, NOW),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(txExtensions.insert).not.toHaveBeenCalled();
    });

    it('should_fail_when_the_contract_is_gone', async () => {
      txContracts.findOne.mockResolvedValue(null);

      await expect(
        service.extend(10, extendDto, 7, NOW),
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
});
