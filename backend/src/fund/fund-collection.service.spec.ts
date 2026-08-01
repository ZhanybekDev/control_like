import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { SettingsService } from '../settings/settings.service';
import {
  TELEGRAM_SENDER,
  type TelegramPhotoRecipient,
  type TelegramReminderRecipient,
} from '../telegram/telegram-sender';
import { FundSettingsService } from './fund-settings.service';
import {
  FundCollectionService,
  LAST_NOTIFIED_SETTING_KEY,
  periodOf,
} from './fund-collection.service';

const CENTRAL = 'Центральный аппарат';
// 09:30 бишкекского времени 1 августа 2026 (UTC+6 → 03:30 UTC).
const AUGUST_1 = new Date('2026-08-01T03:30:00Z');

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
  let stored: Record<string, string>;
  let texts: TelegramReminderRecipient[];
  let photos: TelegramPhotoRecipient[];
  let configured: { amount: number; qr: Buffer; qrMime: string } | null;

  beforeEach(async () => {
    accounts = [];
    stored = {};
    texts = [];
    photos = [];
    configured = { amount: 500, qr: Buffer.from('qr'), qrMime: 'image/png' };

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
          provide: TELEGRAM_SENDER,
          useValue: {
            isConfigured: () => true,
            sendReminders: (list: TelegramReminderRecipient[]) => {
              texts.push(...list);
              return Promise.resolve({ sent: list.length, failed: 0 });
            },
            sendPhotos: (list: TelegramPhotoRecipient[]) => {
              photos.push(...list);
              return Promise.resolve({ sent: list.length, failed: 0 });
            },
          },
        },
      ],
    }).compile();

    service = module.get(FundCollectionService);
  });

  it('should send the amount and the QR to everyone in a configured unit', async () => {
    accounts = [
      account({ id: 1, telegramChatId: '100' }),
      account({ id: 2, telegramChatId: '200' }),
    ];

    await service.notifyForPeriod(AUGUST_1);

    expect(texts.map((t) => t.chatId).sort()).toEqual(['100', '200']);
    expect(texts[0].text).toContain('500');
    expect(photos.map((p) => p.chatId).sort()).toEqual(['100', '200']);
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

  it('should send nothing when the amount or QR is not set', async () => {
    configured = null;
    accounts = [account({ id: 1, telegramChatId: '100' })];

    await service.notifyForPeriod(AUGUST_1);

    expect(texts).toEqual([]);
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

  // Иначе перезапуск контейнера в районе 09:30 разослал бы объявление повторно.
  it('should not announce the same period twice', async () => {
    accounts = [account({ id: 1, telegramChatId: '100' })];

    await service.notifyForPeriod(AUGUST_1);
    await service.notifyForPeriod(AUGUST_1);

    expect(texts).toHaveLength(1);
    expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
  });

  // Крон ежедневный именно ради этого: пропуск 1-го числа не отменяет сбор.
  it('should catch up on a later day when the 1st was missed', async () => {
    accounts = [account({ id: 1, telegramChatId: '100' })];

    await service.notifyForPeriod(new Date('2026-08-05T03:30:00Z'));

    expect(texts).toHaveLength(1);
    expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
  });

  it('should mark quiet periods so the base is not rescanned all month', async () => {
    accounts = [];

    await service.notifyForPeriod(AUGUST_1);

    expect(stored[LAST_NOTIFIED_SETTING_KEY]).toBe('2026-08');
  });
});
