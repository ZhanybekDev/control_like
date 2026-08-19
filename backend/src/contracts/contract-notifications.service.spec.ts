import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { APP_TIME_ZONE } from '../common/time.constants';
import { SettingsService } from '../settings/settings.service';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import { todayIsoInZone } from './contract-status';
import {
  ContractNotificationsService,
  LAST_SENT_SETTING_KEY,
} from './contract-notifications.service';
import { EXPIRED_NOTICE_THRESHOLD } from './contracts.constants';
import { EmploymentContract } from './entities/employment-contract.entity';

interface Recipient {
  chatId: string;
  text: string;
}

// 12:00 UTC 17 августа = 18:00 того же дня в Бишкеке. Момент фиксирован, потому
// что все проверки порогов считаются от него.
const NOW = new Date('2026-08-17T12:00:00Z');

// `runDaily` — единственный метод, который читает системные часы (на то он и
// крон). Ожидаемую отметку дня поэтому считаем той же функцией, что и код: дата,
// зашитая литералом, протухла бы в первую же полночь по Бишкеку.
const todayForCron = (): string => todayIsoInZone(new Date(), APP_TIME_ZONE);

const account = (overrides: Partial<Account> = {}) =>
  ({
    id: 1,
    username: 'ivanov',
    fullName: 'Иван Иванов',
    pssiName: 'Центральный аппарат',
    isActive: true,
    telegramChatId: '100',
    ...overrides,
  }) as Account;

const contract = (overrides: Partial<EmploymentContract> = {}) =>
  ({
    id: 10,
    accountId: 1,
    startDate: '2026-06-01',
    endDate: '2026-08-31',
    terminatedOn: null,
    lastNotifiedDaysLeft: null,
    hrNotifiedDaysLeft: null,
    account: account(),
    ...overrides,
  }) as EmploymentContract;

describe('ContractNotificationsService', () => {
  let service: ContractNotificationsService;

  const contractsRepo = { find: jest.fn(), update: jest.fn() };
  const accountsRepo = { query: jest.fn() };
  const settings = { get: jest.fn(), set: jest.fn() };
  const telegram = { isConfigured: jest.fn(), sendReminders: jest.fn() };

  // Единственное сообщение, отправленное на chatId сотрудника.
  const employeeMessages = (): string[] =>
    telegram.sendReminders.mock.calls
      .flatMap((call: [{ chatId: string; text: string }[]]) => call[0])
      .filter((recipient) => recipient.chatId === '100')
      .map((recipient) => recipient.text);

  // Кадровику уходит два разных сообщения — сводка и адресное предупреждение.
  // Хелперы различают их по началу текста, иначе тесты сводки ловят предупреждение.
  const sentBatches = (): Recipient[][] =>
    telegram.sendReminders.mock.calls.map((call: [Recipient[]]) => call[0]);

  const messagesToHr = (marker: string): string[] =>
    sentBatches()
      .flat()
      .filter((recipient) => recipient.chatId === '900')
      .map((recipient) => recipient.text)
      .filter((text) => text.includes(marker));

  const digestMessages = (): string[] => messagesToHr('Контракты сотрудников');
  const hrAlerts = (): string[] => messagesToHr('заканчивается контракт');

  beforeEach(async () => {
    jest.clearAllMocks();
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    settings.get.mockReturnValue(null);
    accountsRepo.query.mockResolvedValue([{ chatId: '900' }]);
    contractsRepo.find.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractNotificationsService,
        {
          provide: getRepositoryToken(EmploymentContract),
          useValue: contractsRepo,
        },
        { provide: getRepositoryToken(Account), useValue: accountsRepo },
        { provide: SettingsService, useValue: settings },
        { provide: TELEGRAM_SENDER, useValue: telegram },
      ],
    }).compile();
    service = module.get(ContractNotificationsService);
  });

  describe('пороги напоминания сотруднику', () => {
    it.each([
      ['2026-09-16', 30],
      ['2026-08-31', 14],
      ['2026-08-24', 7],
      ['2026-08-20', 3],
      ['2026-08-18', 1],
      ['2026-08-17', 0],
    ])(
      'should_notify_at_the_threshold_for_end_%s',
      async (endDate, threshold) => {
        contractsRepo.find.mockResolvedValue([contract({ endDate })]);

        await service.notifyForToday(NOW);

        expect(contractsRepo.update).toHaveBeenCalledWith(
          { id: 10 },
          { lastNotifiedDaysLeft: threshold },
        );
      },
    );

    it('should_stay_silent_before_the_first_threshold', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-12-31' }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()).toEqual([]);
      expect(contractsRepo.update).not.toHaveBeenCalled();
    });

    it('should_not_repeat_a_threshold_already_sent', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-24', lastNotifiedDaysLeft: 7 }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()).toEqual([]);
    });

    it('should_catch_up_a_missed_day_instead_of_skipping_the_threshold', async () => {
      // Крон не отработал на пороге «7», остаток уже 3 дня. Сравнение на
      // равенство здесь промолчало бы — именно этот режим отказа и опасен.
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20', lastNotifiedDaysLeft: 14 }),
      ]);

      await service.notifyForToday(NOW);

      expect(contractsRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { lastNotifiedDaysLeft: 3 },
      );
    });

    it('should_name_the_real_days_left_after_a_missed_day_not_the_threshold', async () => {
      // Догоняющий порог здесь 7, а остаток — 5. Сообщение о сроке, называющее
      // не тот срок, хуже отсутствия сообщения: по нему планируют.
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', lastNotifiedDaysLeft: 14 }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()[0]).toContain('осталось 5 дней');
      expect(employeeMessages()[0]).not.toContain('осталось 7 дней');
      // Учёт при этом ведётся по порогу — иначе следующий день напомнил бы снова.
      expect(contractsRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { lastNotifiedDaysLeft: 7 },
      );
    });

    it('should_send_an_expiry_notice_not_a_last_day_message_after_the_end', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-10', lastNotifiedDaysLeft: 0 }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()[0]).toContain('Срок вашего контракта истёк');
      expect(employeeMessages()[0]).not.toContain('последний день');
      expect(contractsRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { lastNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD },
      );
    });

    it('should_nag_an_expired_employee_only_once', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({
          endDate: '2026-08-10',
          lastNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD,
        }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()).toEqual([]);
    });

    it('should_skip_an_employee_the_bot_cannot_reach', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ account: account({ telegramChatId: null }) }),
      ]);

      await service.notifyForToday(NOW);

      expect(employeeMessages()).toEqual([]);
      expect(contractsRepo.update).not.toHaveBeenCalled();
    });

    it('should_not_record_a_threshold_that_failed_to_send', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-24' }),
      ]);
      telegram.sendReminders.mockResolvedValue({ sent: 0, failed: 1 });

      await service.notifyForToday(NOW);

      expect(contractsRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('адресное предупреждение кадровику за 5 дней', () => {
    it('should_warn_hr_when_five_days_are_left', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', lastNotifiedDaysLeft: 7 }),
      ]);

      await service.notifyForToday(NOW);

      const [alert] = hrAlerts();
      expect(alert).toContain('Через 5 дней заканчивается контракт');
      expect(alert).toContain('Иван Иванов');
      expect(alert).toContain('22.08.2026');
      expect(contractsRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { hrNotifiedDaysLeft: 5 },
      );
    });

    it('should_stay_quiet_while_more_than_five_days_are_left', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-24', lastNotifiedDaysLeft: 7 }),
      ]);

      await service.notifyForToday(NOW);

      expect(hrAlerts()).toEqual([]);
      expect(contractsRepo.update).not.toHaveBeenCalledWith(
        { id: 10 },
        { hrNotifiedDaysLeft: 5 },
      );
    });

    it('should_never_warn_about_an_already_expired_contract', async () => {
      // Иначе кадровик получает «через -7 дней заканчивается контракт». О
      // просроченных он узнаёт из сводки, и там они повторяются каждый день.
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-10', lastNotifiedDaysLeft: 0 }),
      ]);

      await service.notifyForToday(NOW);

      expect(hrAlerts()).toEqual([]);
      expect(contractsRepo.update).not.toHaveBeenCalledWith(
        { id: 10 },
        { hrNotifiedDaysLeft: 5 },
      );
      // При этом в сводке он есть — просрочку никто не прячет.
      expect(digestMessages()[0]).toContain('ПРОСРОЧЕНЫ');
    });

    it('should_not_warn_hr_twice_about_the_same_contract', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', hrNotifiedDaysLeft: 5 }),
      ]);

      await service.notifyForToday(NOW);

      expect(hrAlerts()).toEqual([]);
    });

    it('should_catch_up_a_missed_day_and_name_the_real_days_left', async () => {
      // Крон не отработал в день порога: остаток уже 3, а предупреждение всё
      // равно обязано уйти — это единственный день, ради которого оно есть.
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20', lastNotifiedDaysLeft: 3 }),
      ]);

      await service.notifyForToday(NOW);

      const [alert] = hrAlerts();
      expect(alert).toContain('Через 3 дня заканчивается контракт');
      expect(contractsRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { hrNotifiedDaysLeft: 5 },
      );
    });

    it('should_not_record_a_warning_that_failed_to_send', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', lastNotifiedDaysLeft: 7 }),
      ]);
      telegram.sendReminders.mockResolvedValue({ sent: 0, failed: 1 });

      await service.notifyForToday(NOW);

      expect(contractsRepo.update).not.toHaveBeenCalledWith(
        { id: 10 },
        { hrNotifiedDaysLeft: 5 },
      );
    });

    it('should_send_the_warning_to_every_personnel_officer', async () => {
      accountsRepo.query.mockResolvedValue([
        { chatId: '900' },
        { chatId: '901' },
      ]);
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', lastNotifiedDaysLeft: 7 }),
      ]);

      await service.notifyForToday(NOW);

      const alertBatch = sentBatches().find((batch) =>
        batch[0]?.text.includes('заканчивается контракт'),
      );
      expect(alertBatch?.map((recipient) => recipient.chatId)).toEqual([
        '900',
        '901',
      ]);
    });

    it('should_survive_having_no_reachable_personnel_officer', async () => {
      accountsRepo.query.mockResolvedValue([]);
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-22', lastNotifiedDaysLeft: 7 }),
      ]);

      await expect(service.notifyForToday(NOW)).resolves.toMatchObject({
        kind: 'sent',
        hrAlerts: 0,
      });
    });
  });

  describe('сводка кадровику', () => {
    it('should_repeat_expired_contracts_every_day_in_a_separate_block', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({
          id: 1,
          endDate: '2026-08-10',
          lastNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD,
        }),
      ]);

      await service.notifyForToday(NOW);

      const [digest] = digestMessages();
      expect(digest).toContain('ПРОСРОЧЕНЫ');
      expect(digest).toContain('Иван Иванов');
      expect(digest).toContain('просрочка 7 дней');
    });

    it('should_list_soon_expiring_contracts_with_the_remaining_days', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20', lastNotifiedDaysLeft: 3 }),
      ]);

      await service.notifyForToday(NOW);

      expect(digestMessages()[0]).toContain('осталось 3 дня');
    });

    it('should_cap_a_long_digest_and_say_how_many_are_hidden', async () => {
      // Без ограничения растущий штат однажды переваливает за предел Telegram в
      // 4096 символов, и сообщение не уходит ЦЕЛИКОМ — вместе с блоком
      // просроченных, ради которого рассылка и существует.
      contractsRepo.find.mockResolvedValue(
        Array.from({ length: 40 }, (_, index) =>
          contract({
            id: index + 1,
            endDate: '2026-08-10',
            lastNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD,
            account: account({
              id: index + 1,
              fullName: `Сотрудник Номер ${index + 1}`,
              telegramChatId: null,
            }),
          }),
        ),
      );

      await service.notifyForToday(NOW);

      const [digest] = digestMessages();
      expect(digest).toContain('…и ещё 25');
      expect(digest.length).toBeLessThan(4096);
    });

    it('should_not_send_an_empty_digest', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-12-31' }),
      ]);

      await expect(service.notifyForToday(NOW)).resolves.toEqual({
        kind: 'nothing-to-report',
      });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    it('should_find_recipients_by_coalesce_and_never_by_or', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.notifyForToday(NOW);

      const [sql] = accountsRepo.query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('COALESCE(a."telegramUsername", a."username")');
      expect(sql).not.toMatch(/OR\s+u\."username"/);
    });

    it('should_exclude_disabled_logins_from_the_digest', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.notifyForToday(NOW);

      const [sql] = accountsRepo.query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('u."disabledAt" IS NULL');
    });

    it('should_survive_having_no_reachable_hr_at_all', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);
      accountsRepo.query.mockResolvedValue([]);

      await expect(service.notifyForToday(NOW)).resolves.toMatchObject({
        kind: 'sent',
        digests: 0,
      });
      expect(employeeMessages()).toHaveLength(1);
    });
  });

  describe('что в рассылку не попадает', () => {
    it('should_ask_the_database_only_for_contracts_that_are_not_terminated', async () => {
      await service.notifyForToday(NOW);

      const [options] = contractsRepo.find.mock.calls[0] as [
        { where: { terminatedOn: unknown } },
      ];
      expect(options.where.terminatedOn).toBeDefined();
    });

    it('should_skip_contracts_of_deactivated_accounts', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({
          endDate: '2026-08-20',
          account: account({ isActive: false }),
        }),
      ]);

      await expect(service.notifyForToday(NOW)).resolves.toEqual({
        kind: 'nothing-to-report',
      });
    });

    it('should_report_a_missing_bot_token_instead_of_pretending_to_send', async () => {
      telegram.isConfigured.mockReturnValue(false);

      await expect(service.notifyForToday(NOW)).resolves.toEqual({
        kind: 'telegram-disabled',
      });
      expect(contractsRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('runDaily', () => {
    it('should_mark_the_day_after_a_successful_run', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.runDaily();

      expect(settings.set).toHaveBeenCalledWith(
        LAST_SENT_SETTING_KEY,
        todayForCron(),
      );
    });

    it('should_do_nothing_twice_on_the_same_day', async () => {
      settings.get.mockReturnValue(todayForCron());

      await service.runDaily();

      expect(contractsRepo.find).not.toHaveBeenCalled();
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    it('should_run_again_once_the_marked_day_is_in_the_past', async () => {
      settings.get.mockReturnValue('2026-08-16');
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.runDaily();

      expect(telegram.sendReminders).toHaveBeenCalled();
    });

    it('should_stay_repeatable_when_run_by_hand_ignoring_the_day_marker', async () => {
      // Ручной прогон отметку не смотрит: администратор нажал кнопку и обязан
      // получить ответ по существу, а не молчаливое «сегодня уже было».
      settings.get.mockReturnValue(todayForCron());
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await expect(service.notifyForToday(NOW)).resolves.toMatchObject({
        kind: 'sent',
      });
    });
  });
});
