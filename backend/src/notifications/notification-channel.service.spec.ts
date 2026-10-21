import { NotificationsService } from './notifications.service';
import { NotificationChannelService } from './notification-channel.service';
import { WebPushService, type DeliveryPerson } from './web-push.service';
import type { TelegramReminderResult } from '../telegram/telegram-sender';

const PERSON: DeliveryPerson = {
  userId: 5,
  accountId: 8,
  chatId: '123',
  pushEnabled: true,
};
const INPUT = {
  accountId: 8,
  chatId: '123',
  text: 'Личное сообщение',
  link: '/tasks/1',
};

describe('NotificationChannelService — Telegram → Web Push', () => {
  const telegram = {
    isConfigured: jest.fn(),
    sendReminders: jest.fn(),
    sendPhotos: jest.fn(),
  };
  const push = {
    publicKey: 'public' as string | null,
    people: jest.fn(),
    send: jest.fn(),
  };
  const notifications = {
    storeExternalMessage: jest.fn(() => Promise.resolve('/messages/7')),
  };
  const service = new NotificationChannelService(
    telegram,
    push as unknown as WebPushService,
    notifications as unknown as NotificationsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    notifications.storeExternalMessage.mockResolvedValue('/messages/7');
    push.publicKey = 'public';
    push.people.mockResolvedValue([PERSON]);
    push.send.mockResolvedValue(1);
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    telegram.sendPhotos.mockResolvedValue({ sent: 1, failed: 0 });
  });

  it('после успешного Telegram не вызывает Push', async () => {
    expect(await service.sendReminders([INPUT])).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(push.send).not.toHaveBeenCalled();
    expect(telegram.sendReminders).toHaveBeenCalledWith(
      [{ chatId: '123', text: INPUT.text }],
      true,
    );
  });

  it('без Telegram отправляет в браузеры аккаунта', async () => {
    push.people.mockResolvedValue([{ ...PERSON, chatId: null }]);
    expect(await service.sendReminders([{ ...INPUT, chatId: null }])).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(telegram.sendReminders).not.toHaveBeenCalled();
    expect(push.send).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ body: INPUT.text, link: '/tasks/1' }),
      true,
    );
  });

  it('при ненастроенном боте использует существующий Push', async () => {
    telegram.isConfigured.mockReturnValue(false);
    await service.sendReminders([INPUT]);
    expect(telegram.sendReminders).not.toHaveBeenCalled();
    expect(push.send).toHaveBeenCalledTimes(1);
  });

  it('резерв запускается только для определённо отклонённого адресата', async () => {
    push.people.mockResolvedValue([
      PERSON,
      { ...PERSON, userId: 6, accountId: 9, chatId: '456' },
    ]);
    telegram.sendReminders
      .mockResolvedValueOnce({ sent: 1, failed: 0 })
      .mockResolvedValueOnce({
        sent: 0,
        failed: 1,
        failures: [{ chatId: '456', definite: true }],
      });
    expect(
      await service.sendReminders([
        INPUT,
        { ...INPUT, accountId: 9, chatId: '456' },
      ]),
    ).toEqual({ sent: 2, failed: 0 });
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(6, expect.anything(), true);
  });

  it.each<TelegramReminderResult>([
    { sent: 0, failed: 1 },
    { sent: 0, failed: 1, failures: [{ chatId: '123', definite: false }] },
  ])('не дублирует неизвестный результат Telegram: %j', async (outcome) => {
    telegram.sendReminders.mockResolvedValue(outcome);
    expect(await service.sendReminders([INPUT])).toEqual({
      sent: 0,
      failed: 1,
    });
    expect(push.send).not.toHaveBeenCalled();
  });

  it('успешные текст и QR остаются в Telegram', async () => {
    expect(
      await service.sendReminders([
        { ...INPUT, photo: { photo: Buffer.from('qr'), filename: 'qr.png' } },
      ]),
    ).toEqual({ sent: 2, failed: 0 });
    expect(telegram.sendPhotos).toHaveBeenCalledTimes(1);
    expect(push.send).not.toHaveBeenCalled();
  });

  it('не дублирует сбор после частичного успеха Telegram', async () => {
    telegram.sendPhotos.mockResolvedValue({
      sent: 0,
      failed: 1,
      failures: [{ chatId: '123', definite: true }],
    });
    expect(
      await service.sendReminders([
        { ...INPUT, photo: { photo: Buffer.from('qr'), filename: 'qr.png' } },
      ]),
    ).toEqual({ sent: 1, failed: 1 });
    expect(push.send).not.toHaveBeenCalled();
  });

  it('сохраняет Telegram для сотрудника без веб-логина', async () => {
    push.people.mockResolvedValue([
      { ...PERSON, userId: null, pushEnabled: false },
    ]);
    expect(await service.sendReminders([INPUT])).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(push.send).not.toHaveBeenCalled();
  });

  it('отключённого сотрудника не уведомляет', async () => {
    push.people.mockResolvedValue([]);
    await service.sendReminders([INPUT]);
    expect(telegram.sendReminders).not.toHaveBeenCalled();
    expect(push.send).not.toHaveBeenCalled();
  });

  it('отсутствие обоих каналов не роняет вызов', async () => {
    push.people.mockResolvedValue([
      { ...PERSON, chatId: null, pushEnabled: false },
    ]);
    expect(await service.sendReminders([INPUT])).toEqual({
      sent: 0,
      failed: 0,
    });
  });
  it('не считает привязанный Telegram доступным, если бот не настроен', () => {
    telegram.isConfigured.mockReturnValue(false);
    expect(service.canReach({ chatId: '123', pushEnabled: false })).toBe(false);
    expect(service.canReach({ chatId: null, pushEnabled: true })).toBe(true);
    push.publicKey = null;
    expect(service.canReach({ chatId: null, pushEnabled: true })).toBe(false);
  });
  it('ошибка Push посередине не прерывает доставку остальным', async () => {
    push.people.mockResolvedValue([
      PERSON,
      { ...PERSON, userId: 6, accountId: 9, chatId: null },
      { ...PERSON, userId: 7, accountId: 10, chatId: '789' },
    ]);
    push.send.mockRejectedValueOnce(new Error('database unavailable'));
    expect(
      await service.sendReminders([
        INPUT,
        { ...INPUT, accountId: 9, chatId: null },
        { ...INPUT, accountId: 10, chatId: '789' },
      ]),
    ).toEqual({ sent: 2, failed: 1 });
    expect(telegram.sendReminders).toHaveBeenCalledTimes(2);
  });

  it('длинный текст сохраняется полностью в личном ресурсе, Push содержит его ссылку', async () => {
    push.people.mockResolvedValue([{ ...PERSON, chatId: null }]);
    const text = 'x'.repeat(400) + ' Важное окончание';
    await service.sendReminders([{ ...INPUT, text, chatId: null, link: '/' }]);
    expect(notifications.storeExternalMessage).toHaveBeenCalledWith(5, {
      title: 'ССИ',
      body: text,
      link: '/',
    });
    expect(push.send).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ link: '/messages/7' }),
      true,
    );
  });
});
