import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { APP_TIME_ZONE } from '../common/time.constants';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { SettingsService } from '../settings/settings.service';
import { todayIsoInZone } from './contract-status';
import { ALL_MAILINGS } from '../auth/permissions';
import {
  ContractNotificationsService,
  DIGEST_MAILING,
  LAST_SENT_SETTING_KEY,
} from './contract-notifications.service';
import { EXPIRED_NOTICE_THRESHOLD } from './contracts.constants';
import { EmploymentContract } from './entities/employment-contract.entity';
import { EDITABLE_TEXTS } from '../mailings/mailing-templates.catalog';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { renderTemplate } from '../mailings/template';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';

// Двойник расписания: по умолчанию время уже наступило, потому что тесты этих
// файлов — про содержимое рассылок, а не про часы. Тест, которому нужна
// обратная ситуация, подменяет ответ сам.
const mailingSchedules = { timePassed: jest.fn(() => true) };

beforeEach(() => {
  mailingSchedules.timePassed.mockReturnValue(true);
});

// Двойник службы шаблонов отдаёт ВСТРОЕННЫЙ текст из каталога. Благодаря этому
// проверки ниже сравнивают письма с теми же строками, что и до появления
// редактируемых текстов: если встроенный шаблон разойдётся с прежней
// константой, упадут именно они.
const templates = {
  render: jest.fn((code: string, values: Record<string, string>) =>
    renderTemplate(builtInBody(code), values),
  ),
};

function builtInBody(code: string): string {
  const text = EDITABLE_TEXTS.find((item) => item.code === code);
  if (!text) throw new Error(`Нет текста с кодом ${code}`);
  return text.body;
}

// Двойник возвращается к встроенному поведению перед каждым тестом: подменённый
// в одном тесте шаблон иначе достался бы и следующим — `clearAllMocks` чистит
// вызовы, но не подменённую реализацию.
beforeEach(() => {
  templates.render.mockImplementation(
    (code: string, values: Record<string, string>) =>
      renderTemplate(builtInBody(code), values),
  );
});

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

const contract = (overrides: Partial<EmploymentContract> = {}) =>
  ({
    id: 10,
    fullName: 'Иван Иванов',
    pin: '20910200300383',
    position: 'Специалист',
    district: 'Центральный аппарат',
    startDate: '2026-06-01',
    endDate: '2026-08-31',
    terminatedOn: null,
    hrNotifiedDaysLeft: null,
    ...overrides,
  }) as EmploymentContract;

describe('ContractNotificationsService', () => {
  let service: ContractNotificationsService;

  const contractsRepo = { find: jest.fn(), update: jest.fn() };
  const accountsRepo = { query: jest.fn() };
  const settings = { get: jest.fn(), set: jest.fn() };
  const telegram = { isConfigured: jest.fn(), sendReminders: jest.fn() };
  const mailings = { recipientsFor: jest.fn(), isSubscribed: jest.fn() };

  const sentBatches = (): Recipient[][] =>
    telegram.sendReminders.mock.calls.map((call: [Recipient[]]) => call[0]);

  // Кадровику уходит два разных сообщения — сводка и адресное предупреждение.
  // Хелперы различают их по началу текста, иначе тесты сводки ловят предупреждение.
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
    accountsRepo.query.mockResolvedValue([]);
    mailings.recipientsFor.mockResolvedValue([{ accountId: 9, chatId: '900' }]);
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
        { provide: NotificationChannelService, useValue: telegram },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
        { provide: MailingSchedulesService, useValue: mailingSchedules },
      ],
    }).compile();
    service = module.get(ContractNotificationsService);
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
      mailings.recipientsFor.mockResolvedValue([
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
      mailings.recipientsFor.mockResolvedValue([]);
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
          hrNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD,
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
            fullName: `Сотрудник Номер ${index + 1}`,
            hrNotifiedDaysLeft: EXPIRED_NOTICE_THRESHOLD,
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

    /**
     * Правило про склейку логина через COALESCE никуда не делось — оно
     * переехало вместе с запросом в `MailingRecipientsService` и проверяется
     * там же. Здесь остаётся обратное утверждение: сводка своего запроса к
     * аккаунтам БОЛЬШЕ НЕ СТРОИТ. Две копии одного SQL разъезжались бы на
     * первой же правке.
     */
    it('should_not_build_its_own_recipient_query_any_more', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.notifyForToday(NOW);

      expect(accountsRepo.query).not.toHaveBeenCalled();
    });

    /**
     * Отбор получателей переехал в общий сервис — вместе с ним переехали и
     * проверки его SQL (`mailings/mailing-recipients.service.spec.ts`).
     *
     * Здесь остаётся то, за что отвечает сводка: спросить получателей ПО КОДУ
     * ПОДПИСКИ, а не по праву вести реестр. Раньше это было одно и то же, и
     * отписать кадровика от ежедневного письма, оставив ему реестр, было нечем.
     */
    it('should_ask_for_recipients_by_the_mailing_subscription', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.notifyForToday(NOW);

      expect(mailings.recipientsFor).toHaveBeenCalledWith(DIGEST_MAILING);
    });

    it('should_not_pick_recipients_by_the_registry_permission_any_more', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);

      await service.notifyForToday(NOW);

      const asked = mailings.recipientsFor.mock.calls.flat();
      expect(asked).not.toContain('contracts.manage');
    });

    it('should_use_a_mailing_that_actually_exists_in_the_catalog', () => {
      expect(ALL_MAILINGS).toContain(DIGEST_MAILING);
    });

    it('should_survive_having_no_reachable_hr_at_all', async () => {
      contractsRepo.find.mockResolvedValue([
        contract({ endDate: '2026-08-20' }),
      ]);
      mailings.recipientsFor.mockResolvedValue([]);

      // Сводку отправить некому, но предупреждение по контракту всё равно
      // считается обработанным — падать из-за отсутствия адресата нельзя.
      await expect(service.notifyForToday(NOW)).resolves.toMatchObject({
        kind: 'sent',
        digests: 0,
      });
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

    it('should_report_a_missing_bot_token_instead_of_pretending_to_send', async () => {
      telegram.isConfigured.mockReturnValue(false);

      await expect(service.notifyForToday(NOW)).resolves.toEqual({
        kind: 'telegram-disabled',
      });
      expect(contractsRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('расписание', () => {
    it('до назначенного времени сводку не шлёт', async () => {
      mailingSchedules.timePassed.mockReturnValue(false);

      await service.runDaily(new Date('2026-08-28T04:00:00Z'));

      expect(telegram.sendReminders).not.toHaveBeenCalled();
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
