import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { SettingsService } from '../settings/settings.service';
import {
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
import {
  BirthdayNotificationsService,
  LAST_SENT_SETTING_KEY,
} from './birthday-notifications.service';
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
// 09:00 бишкекского времени 31 июля 2026.
const JULY_31 = new Date('2026-07-31T03:00:00Z');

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

describe('BirthdayNotificationsService', () => {
  let service: BirthdayNotificationsService;
  let sent: TelegramReminderRecipient[];
  let stored: Record<string, string>;
  let accounts: Account[];
  // По умолчанию подписаны все: остальные тесты файла — про именинников,
  // а не про подписку.
  const mailings = {
    subscribedIds: jest.fn((_mailing: string, ids: readonly number[]) =>
      Promise.resolve(new Set(ids)),
    ),
  };

  const telegram: TelegramSender = {
    isConfigured: () => true,
    sendReminders: jest.fn((recipients: TelegramReminderRecipient[]) => {
      sent.push(...recipients);
      return Promise.resolve({ sent: recipients.length, failed: 0 });
    }),
  };

  beforeEach(async () => {
    sent = [];
    stored = {};
    accounts = [];
    mailings.subscribedIds.mockImplementation(
      (_mailing: string, ids: readonly number[]) =>
        Promise.resolve(new Set(ids)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BirthdayNotificationsService,
        {
          provide: getRepositoryToken(Account),
          useValue: { find: jest.fn(() => Promise.resolve(accounts)) },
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
        { provide: NotificationChannelService, useValue: telegram },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
        { provide: MailingSchedulesService, useValue: mailingSchedules },
      ],
    }).compile();

    service = module.get(BirthdayNotificationsService);
    jest.clearAllMocks();
  });

  it('should stay silent until the configured time', async () => {
    mailingSchedules.timePassed.mockReturnValue(false);
    accounts = [
      account({ id: 1, fullName: 'Именинник Иван', birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: '100' }),
    ];

    await service.runDaily(JULY_31);

    expect(sent).toEqual([]);
  });

  it('should not notify roles unsubscribed from the birthday mailing', async () => {
    mailings.subscribedIds.mockImplementation(
      (mailing: string, ids: readonly number[]) =>
        Promise.resolve(
          mailing === 'mail.birthdays' ? new Set<number>() : new Set(ids),
        ),
    );
    accounts = [
      account({ id: 1, fullName: 'Именинник Иван', birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: '100' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent).toEqual([]);
  });

  it('should notify colleagues of the same unit', async () => {
    accounts = [
      account({ id: 1, fullName: 'Именинник Иван', birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: '100' }),
      account({ id: 3, telegramChatId: '200' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent.map((r) => r.chatId).sort()).toEqual(['100', '200']);
    expect(sent[0].text).toContain('Именинник Иван');
    expect(sent[0].text).toContain('36');
  });

  // Человеку не пишут о его собственном дне рождения.
  it('should not notify the celebrant themselves', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-07-31', telegramChatId: '100' }),
      account({ id: 2, telegramChatId: '200' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent.map((r) => r.chatId)).toEqual(['200']);
  });

  // Главное требование: рассылка замкнута на ПССИ именинника.
  it('should not reach colleagues from another unit', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: '100' }),
      account({ id: 3, telegramChatId: '999', pssiName: 'ПССИ Ош' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent.map((r) => r.chatId)).toEqual(['100']);
  });

  // Уехавший в командировку на полгода не должен выпасть из родного коллектива,
  // а в принимающем его уже знают — поздравляют обе стороны.
  it('поздравляет откомандированного силами обоих подразделений', async () => {
    accounts = [
      account({
        id: 1,
        birthDate: '1990-07-31',
        secondedTo: 'ПССИ Ош',
        secondedFrom: '2026-07-01',
        secondedUntil: '2026-12-31',
      }),
      account({ id: 2, telegramChatId: '100' }),
      account({ id: 3, telegramChatId: '999', pssiName: 'ПССИ Ош' }),
      account({ id: 4, telegramChatId: '777', pssiName: 'ПССИ Талас' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent.map((r) => r.chatId).sort()).toEqual(['100', '999']);
  });

  // Срок вышел — коллеги принимающего района о его дне рождения уже не узнают.
  it('после возвращения поздравляет только родное подразделение', async () => {
    accounts = [
      account({
        id: 1,
        birthDate: '1990-07-31',
        secondedTo: 'ПССИ Ош',
        secondedFrom: '2026-01-01',
        secondedUntil: '2026-06-30',
      }),
      account({ id: 2, telegramChatId: '100' }),
      account({ id: 3, telegramChatId: '999', pssiName: 'ПССИ Ош' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent.map((r) => r.chatId)).toEqual(['100']);
  });

  it('should include active colleagues without Telegram for browser delivery', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: null }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent).toEqual([
      expect.objectContaining({ accountId: 2, chatId: null }),
    ]);
  });

  it('should ignore deactivated celebrants and deactivated colleagues', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-07-31', isActive: false }),
      account({ id: 2, telegramChatId: '100' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent).toEqual([]);
  });

  it('should send nothing on a day with no birthdays', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-01-01' }),
      account({ id: 2, telegramChatId: '100' }),
    ];

    await service.notifyForToday(JULY_31);

    expect(sent).toEqual([]);
  });

  // Иначе каждый рестарт контейнера в районе 09:00 слал бы поздравления заново.
  it('should not send twice on the same day', async () => {
    accounts = [
      account({ id: 1, birthDate: '1990-07-31' }),
      account({ id: 2, telegramChatId: '100' }),
    ];

    await service.notifyForToday(JULY_31);
    await service.notifyForToday(JULY_31);

    expect(sent).toHaveLength(1);
    expect(stored[LAST_SENT_SETTING_KEY]).toBe('2026-07-31');
  });

  it('should mark quiet days too so they are not rescanned all day', async () => {
    accounts = [account({ id: 1, birthDate: '1990-01-01' })];

    await service.notifyForToday(JULY_31);

    expect(stored[LAST_SENT_SETTING_KEY]).toBe('2026-07-31');
  });

  it('should do nothing when no bot token is configured', async () => {
    const quiet = new BirthdayNotificationsService(
      { find: jest.fn(() => Promise.resolve(accounts)) } as never,
      {
        get: () => null,
        set: () => Promise.resolve(),
      } as never,
      { isConfigured: () => false, sendReminders: jest.fn() },
    );

    const result = await quiet.notifyForToday(JULY_31);

    expect(result).toEqual({ sent: 0, failed: 0 });
  });
});
