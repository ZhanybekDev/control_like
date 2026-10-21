import {
  type ChannelRecipient,
  NotificationChannelService,
} from '../notifications/notification-channel.service';
import { Logger } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { SettingsService } from '../settings/settings.service';
import {
  type TelegramPhotoRecipient,
  type TelegramReminderRecipient,
} from '../telegram/telegram-sender';
import { FundSettingsService } from './fund-settings.service';
import {
  FundContributionsService,
  type ContributionView,
} from './fund-contributions.service';
import {
  FundCollectionService,
  LAST_NOTIFIED_SETTING_KEY,
  periodOf,
} from './fund-collection.service';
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

const CENTRAL = 'Центральный аппарат';
// 09:30 бишкекского времени 1 августа 2026 (UTC+6 → 03:30 UTC).
const AUGUST_1 = new Date('2026-08-01T03:30:00Z');
const AUGUST_5 = new Date('2026-08-05T03:30:00Z');

function account(overrides: Partial<Account> & { id: number }): Account {
  return {
    username: `user${overrides.id}`,
    fullName: `Сотрудник ${overrides.id}`,
    pssiName: CENTRAL,
    position: null,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    avatar: null,
    avatarMime: null,
    telegramChatId: null,
    phone: '+996700000000',
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function contribution(accountId: number): ContributionView {
  return {
    id: accountId,
    accountId,
    paidAt: AUGUST_1.toISOString(),
    hasReceipt: true,
  };
}

describe('periodOf', () => {
  // Бишкек это UTC+6, поэтому шесть часов каждые сутки месяц в UTC другой.
  // Платёж 1 августа в 05:20 по местному — это 31 июля 23:20 UTC.
  it('should use the Bishkek month, not the UTC one', () => {
    expect(periodOf(new Date('2026-07-31T23:20:00Z'))).toBe('2026-08');
  });

  it('should keep the same month for midday UTC', () => {
    expect(periodOf(new Date('2026-08-15T09:00:00Z'))).toBe('2026-08');
  });
});

describe('FundCollectionService', () => {
  let service: FundCollectionService;
  let accounts: Account[];
  let paid: ContributionView[];
  let stored: Record<string, string>;
  let texts: TelegramReminderRecipient[];
  let photos: TelegramPhotoRecipient[];
  let configured: { amount: number; qr: Buffer; qrMime: string } | null;
  let telegramConfigured: boolean;
  // По умолчанию подписаны все: остальные тесты файла — про сбор, а не про подписку.
  const mailings = {
    subscribedIds: jest.fn((_mailing: string, ids: readonly number[]) =>
      Promise.resolve(new Set(ids)),
    ),
  };

  beforeEach(async () => {
    accounts = [];
    paid = [];
    stored = {};
    texts = [];
    photos = [];
    configured = { amount: 500, qr: Buffer.from('qr'), qrMime: 'image/png' };
    telegramConfigured = true;
    mailings.subscribedIds.mockImplementation(
      (_mailing: string, ids: readonly number[]) =>
        Promise.resolve(new Set(ids)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundCollectionService,
        {
          provide: getRepositoryToken(Account),
          useValue: { find: () => Promise.resolve(accounts) },
        },
        {
          provide: SettingsService,
          useValue: {
            get: (key: string) => stored[key] ?? null,
            set: (key: string, value: string) => {
              stored[key] = value;
              return Promise.resolve();
            },
          },
        },
        {
          provide: FundSettingsService,
          useValue: { configured: () => Promise.resolve(configured) },
        },
        {
          provide: FundContributionsService,
          useValue: { listForPeriod: () => Promise.resolve(paid) },
        },
        {
          provide: NotificationChannelService,
          useValue: {
            isConfigured: () => telegramConfigured,
            reachableAccountIds: (ids: number[]) =>
              Promise.resolve(
                new Set(
                  accounts
                    .filter(
                      (account) =>
                        ids.includes(account.id) && account.telegramChatId,
                    )
                    .map((account) => account.id),
                ),
              ),
            sendReminders: (list: ChannelRecipient[]) => {
              texts.push(...(list as TelegramReminderRecipient[]));
              photos.push(
                ...list
                  .filter((item) => item.photo)
                  .map((item) => ({ chatId: item.chatId!, ...item.photo! })),
              );
              return Promise.resolve({
                sent: list.length + list.filter((item) => item.photo).length,
                failed: 0,
              });
            },
            sendPhotos: (list: TelegramPhotoRecipient[]) => {
              photos.push(...list);
              return Promise.resolve({ sent: list.length, failed: 0 });
            },
          },
        },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
        { provide: MailingSchedulesService, useValue: mailingSchedules },
      ],
    }).compile();

    service = module.get(FundCollectionService);
  });

  describe('notifyForPeriod', () => {
    it('should not notify roles unsubscribed from the fund mailing', async () => {
      mailings.subscribedIds.mockImplementation(
        (mailing: string, ids: readonly number[]) =>
          Promise.resolve(
            mailing === 'mail.fund' ? new Set<number>() : new Set(ids),
          ),
      );
      accounts = [account({ id: 1, telegramChatId: '100' })];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
      expect(photos).toEqual([]);
      expect(outcome).toEqual({ status: 'nobody-to-notify' });
    });

    it('should send the amount and the QR to everyone with a bot chat', async () => {
      accounts = [
        account({ id: 1, telegramChatId: '100' }),
        account({ id: 2, telegramChatId: '200' }),
      ];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts.map((t) => t.chatId).sort()).toEqual(['100', '200']);
      expect(texts[0].text).toContain('500');
      expect(photos.map((p) => p.chatId).sort()).toEqual(['100', '200']);
      expect(outcome).toEqual({
        status: 'sent',
        recipients: 2,
        sent: 4,
        failed: 0,
      });
    });

    // Сбор общий, поэтому подразделение получателя роли не играет.
    it('should notify every unit from the one shared setting', async () => {
      accounts = [
        account({ id: 1, telegramChatId: '100' }),
        account({ id: 2, telegramChatId: '999', pssiName: 'ПССИ Ош' }),
      ];

      await service.notifyForPeriod(AUGUST_1);

      expect(texts.map((t) => t.chatId).sort()).toEqual(['100', '999']);
    });

    // Просить денег у того, кто уже прислал чек, — худший вид напоминания.
    it('should skip employees whose contribution is already recorded', async () => {
      accounts = [
        account({ id: 1, telegramChatId: '100' }),
        account({ id: 2, telegramChatId: '200' }),
      ];
      paid = [contribution(1)];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts.map((t) => t.chatId)).toEqual(['200']);
      expect(photos.map((p) => p.chatId)).toEqual(['200']);
      expect(outcome).toEqual({
        status: 'sent',
        recipients: 1,
        sent: 2,
        failed: 0,
      });
    });

    it('should report nobody-to-notify once everyone has paid', async () => {
      accounts = [account({ id: 1, telegramChatId: '100' })];
      paid = [contribution(1)];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
      expect(outcome).toEqual({ status: 'nobody-to-notify' });
    });

    it('should report not-configured when the amount or QR is not set', async () => {
      configured = null;
      accounts = [account({ id: 1, telegramChatId: '100' })];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
      expect(outcome).toEqual({ status: 'not-configured' });
    });

    it('should report telegram-disabled when the bot token is missing', async () => {
      telegramConfigured = false;
      accounts = [account({ id: 1, telegramChatId: '100' })];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
      expect(outcome).toEqual({ status: 'telegram-disabled' });
    });

    it('should skip people who never started the bot', async () => {
      accounts = [account({ id: 1, telegramChatId: null })];

      await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
    });

    it('should ignore deactivated employees', async () => {
      accounts = [account({ id: 1, telegramChatId: '100', isActive: false })];

      await service.notifyForPeriod(AUGUST_1);

      expect(texts).toEqual([]);
    });

    // Ручная отправка — инструмент напоминания должникам, поэтому отметка
    // периода её не блокирует. Повторно потревожить одного человека за один
    // взнос всё равно нельзя: заплатившие отсеиваются фильтром.
    it('should stay repeatable within an already announced period', async () => {
      accounts = [account({ id: 1, telegramChatId: '100' })];

      await service.notifyForPeriod(AUGUST_1);
      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(texts).toHaveLength(2);
      expect(outcome).toEqual({
        status: 'sent',
        recipients: 1,
        sent: 2,
        failed: 0,
      });
    });

    it('should mark quiet periods so the base is not rescanned all month', async () => {
      accounts = [];

      const outcome = await service.notifyForPeriod(AUGUST_1);

      expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
      expect(outcome).toEqual({ status: 'nobody-to-notify' });
    });
  });

  describe('расписание', () => {
    /**
     * Тик поминутный, а эта ветка отметку периода не ставит намеренно: сумма
     * может появиться позже. Без ограничения лог получал бы полторы тысячи
     * одинаковых строк в сутки, и настоящая ошибка в них утонула бы.
     */
    it('о ненастроенном сборе предупреждает раз в день, а не каждый тик', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      configured = null;

      await service.runDaily(AUGUST_1);
      await service.runDaily(AUGUST_1);
      await service.runDaily(AUGUST_1);

      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('до назначенного времени не объявляет сбор', async () => {
      mailingSchedules.timePassed.mockReturnValue(false);
      accounts = [account({ id: 1, telegramChatId: '100' })];

      await service.runDaily(AUGUST_1);

      expect(texts).toEqual([]);
    });
  });

  describe('runDaily', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    // Иначе суточный тик рассылал бы объявление каждый день до конца месяца.
    it('should not announce the same period twice', async () => {
      jest.useFakeTimers({ now: AUGUST_1 });
      accounts = [account({ id: 1, telegramChatId: '100' })];

      await service.runDaily();
      await service.runDaily();

      expect(texts).toHaveLength(1);
      expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
    });

    // Крон ежедневный именно ради этого: пропуск 1-го числа не отменяет сбор.
    it('should catch up on a later day when the 1st was missed', async () => {
      jest.useFakeTimers({ now: AUGUST_5 });
      accounts = [account({ id: 1, telegramChatId: '100' })];

      await service.runDaily();

      expect(texts).toHaveLength(1);
      expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
    });

    it('should announce again once a new period starts', async () => {
      jest.useFakeTimers({ now: AUGUST_1 });
      accounts = [account({ id: 1, telegramChatId: '100' })];
      await service.runDaily();

      jest.setSystemTime(new Date('2026-09-01T03:30:00Z'));
      await service.runDaily();

      expect(texts).toHaveLength(2);
      expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-09');
    });
  });
});
