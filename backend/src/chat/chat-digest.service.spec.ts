import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test } from '@nestjs/testing';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { ChatDigestService } from './chat-digest.service';
import { ChatDirectoryService } from './chat-directory.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { ChatConfig } from './chat.config';

const ROWS = [
  {
    id: 11,
    userId: 5,
    kind: 'chat_message' as const,
    title: 'Каб. 3 · Бухгалтерия',
    body: 'Анна: Акты готовы',
    link: '/chats/3',
    count: 3,
  },
  {
    id: 12,
    userId: 5,
    kind: 'task_status' as const,
    title: 'Бакыт: новый статус задачи',
    body: '«Сверка» — В работе',
    link: '/tasks/7',
    count: 1,
  },
];

describe('ChatDigestService', () => {
  let service: ChatDigestService;

  const notifications = { takeDueDigests: jest.fn() };
  const config = {
    siteUrl: 'https://nod.ssi.kg' as string | null,
    // Настоящая сборка ссылки Mini App поверх адреса, который тест меняет.
    miniApp: {
      url: null as string | null,
      link(path: string) {
        return MiniAppConfig.prototype.link.call(this, path);
      },
    },
    telegramButton(...args: Parameters<ChatConfig['telegramButton']>) {
      return ChatConfig.prototype.telegramButton.apply(
        this as unknown as ChatConfig,
        args,
      );
    },
  };
  const realtime = { presence: { onlineUserIds: jest.fn(() => [8]) } };
  const directory = { person: jest.fn() };
  const telegram = {
    isConfigured: jest.fn(() => true),
    sendReminders: jest.fn(() => Promise.resolve({ sent: 1, failed: 0 })),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    config.miniApp.url = null;
    const module = await Test.createTestingModule({
      providers: [
        ChatDigestService,
        { provide: NotificationsService, useValue: notifications },
        { provide: RealtimeService, useValue: realtime },
        { provide: ChatDirectoryService, useValue: directory },
        { provide: ChatConfig, useValue: config },
        { provide: NotificationChannelService, useValue: telegram },
      ],
    }).compile();
    service = module.get(ChatDigestService);
  });

  it('should_take_only_people_who_are_still_offline', async () => {
    notifications.takeDueDigests.mockResolvedValueOnce([]);
    await service.send();
    expect(notifications.takeDueDigests).toHaveBeenCalledWith([8]);
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });

  it('should_send_one_message_per_person_listing_everything_unread', async () => {
    notifications.takeDueDigests.mockResolvedValueOnce(ROWS);
    directory.person.mockResolvedValueOnce({
      telegramChatId: '555',
      language: 'ru',
    });
    await service.send();
    expect(telegram.sendReminders).toHaveBeenCalledWith([
      {
        userId: 5,
        link: '/tasks/7',
        tag: 'digest-11-12',
        chatId: '555',
        text: [
          'Непрочитанное: 4',
          'Бакыт: новый статус задачи\n«Сверка» — В работе',
          'Каб. 3 · Бухгалтерия (3)\nАнна: Акты готовы',
        ].join('\n\n'),
        // «Открыть» — к самому свежему.
        button: { text: 'Открыть', url: 'https://nod.ssi.kg/tasks/7' },
      },
    ]);
  });

  it('should_open_the_newest_thread_in_the_mini_app', async () => {
    config.miniApp.url = 'https://nod.ssi.kg/app';
    notifications.takeDueDigests.mockResolvedValueOnce([
      { ...ROWS[0], id: 20, link: '/chats/7%D0%B0' },
      ROWS[1],
    ]);
    directory.person.mockResolvedValueOnce({
      telegramChatId: '555',
      language: 'ru',
    });
    await service.send();
    const [[recipients]] = telegram.sendReminders.mock.calls as unknown as [
      [{ button: unknown }[]],
    ];
    expect(recipients[0].button).toEqual({
      text: 'Открыть',
      webApp: 'https://nod.ssi.kg/app?to=%2Fchats%2F7%25D0%25B0',
    });
  });

  it('should_write_in_the_language_of_the_employee', async () => {
    notifications.takeDueDigests.mockResolvedValueOnce([ROWS[0]]);
    directory.person.mockResolvedValueOnce({
      telegramChatId: '555',
      language: 'ky',
    });
    await service.send();
    const [[recipients]] = telegram.sendReminders.mock.calls as unknown as [
      [{ text: string; button: { text: string } }[]],
    ];
    expect(recipients[0].text.startsWith('Окула элек: 3')).toBe(true);
    expect(recipients[0].button.text).toBe('Ачуу');
  });

  it('should_skip_someone_without_a_chat_with_the_bot', async () => {
    notifications.takeDueDigests.mockResolvedValueOnce(ROWS);
    directory.person.mockResolvedValueOnce({
      telegramChatId: null,
      language: 'ru',
    });
    await service.send();
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });
  it('Push и Telegram открывают самое новое событие при несортированных строках', async () => {
    notifications.takeDueDigests.mockResolvedValueOnce([
      { ...ROWS[0], id: 20, link: '/chats/new' },
      ROWS[1],
    ]);
    directory.person.mockResolvedValueOnce({
      telegramChatId: '555',
      language: 'ru',
    });
    await service.send();
    expect(telegram.sendReminders).toHaveBeenCalledWith([
      expect.objectContaining({
        link: '/chats/new',
        button: { text: 'Открыть', url: 'https://nod.ssi.kg/chats/new' },
      }),
    ]);
  });
});
