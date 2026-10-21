import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import webpush, { WebPushError } from 'web-push';
import { NotificationsConfig } from './notifications.config';
import { PushSubscription } from './push-subscription.entity';
import {
  type DeliveryPerson,
  WebPushService,
  isPushServiceEndpoint,
} from './web-push.service';

jest.mock('web-push', () => {
  const actual = jest.requireActual<typeof import('web-push')>('web-push');
  return {
    __esModule: true,
    WebPushError: actual.WebPushError,
    default: { setVapidDetails: jest.fn(), sendNotification: jest.fn() },
  };
});

const send = jest.mocked(webpush.sendNotification);

const SUBSCRIPTION = {
  id: 3,
  userId: 5,
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: 'key',
  auth: 'secret',
} as PushSubscription;

const PAYLOAD = {
  title: 'Каб. 3 · Бухгалтерия',
  body: 'Анна: Акты готовы',
  link: '/chats/3',
  tag: 'chat:30',
};

describe('isPushServiceEndpoint', () => {
  it('should_accept_the_push_services_of_real_browsers', () => {
    expect(isPushServiceEndpoint(SUBSCRIPTION.endpoint)).toBe(true);
    expect(
      isPushServiceEndpoint(
        'https://updates.push.services.mozilla.com/wpush/v2/x',
      ),
    ).toBe(true);
    expect(isPushServiceEndpoint('https://web.push.apple.com/QK')).toBe(true);
    expect(
      isPushServiceEndpoint(
        'https://wns2-par02p.notify.windows.com/w/?token=x',
      ),
    ).toBe(true);
  });

  // Сервер сам шлёт запросы на адрес подписки — чужой адрес открыл бы ему
  // дорогу во внутреннюю сеть.
  it('should_refuse_any_other_address', () => {
    expect(isPushServiceEndpoint('https://minio:9000/chat')).toBe(false);
    expect(
      isPushServiceEndpoint('http://fcm.googleapis.com/fcm/send/abc'),
    ).toBe(false);
    expect(isPushServiceEndpoint('https://fcm.googleapis.com.evil.io/x')).toBe(
      false,
    );
    expect(isPushServiceEndpoint('не адрес')).toBe(false);
  });
});

describe('WebPushService', () => {
  const subscriptions = {
    manager: {
      transaction: async (operation: (manager: unknown) => Promise<void>) =>
        operation({ query: jest.fn(), getRepository: () => subscriptions }),
    },
    query: jest.fn(
      (): Promise<DeliveryPerson[]> =>
        Promise.resolve([
          { userId: 5, accountId: 8, chatId: null, pushEnabled: true },
        ]),
    ),
    find: jest.fn(() => Promise.resolve([SUBSCRIPTION])),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
    delete: jest.fn(() => Promise.resolve({ affected: 1 })),
  };

  async function service(configured: boolean): Promise<WebPushService> {
    const module = await Test.createTestingModule({
      providers: [
        WebPushService,
        {
          provide: NotificationsConfig,
          useValue: {
            telegramConfigured: true,
            vapid: configured
              ? {
                  publicKey: 'pub',
                  privateKey: 'priv',
                  subject: 'mailto:it@ssi.kg',
                }
              : null,
          },
        },
        {
          provide: getRepositoryToken(PushSubscription),
          useValue: subscriptions,
        },
      ],
    }).compile();
    return module.get(WebPushService);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    subscriptions.query.mockResolvedValue([
      { userId: 5, accountId: 8, chatId: null, pushEnabled: true },
    ]);
  });

  it('should_encrypt_to_every_browser_and_remember_the_success', async () => {
    send.mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    await (await service(true)).send(5, PAYLOAD);
    expect(send).toHaveBeenCalledWith(
      {
        endpoint: SUBSCRIPTION.endpoint,
        keys: { p256dh: 'key', auth: 'secret' },
      },
      expect.stringContaining('notification'),
      expect.objectContaining({
        TTL: 43200,
      }),
    );
    expect(send.mock.calls[0][2]?.topic).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(subscriptions.update).toHaveBeenCalledWith(
      { id: 3, userId: 5, p256dh: 'key', auth: 'secret' },
      { lastSuccessAt: expect.any(Date) as Date },
    );
  });

  it('should_forget_a_subscription_the_browser_dropped', async () => {
    send.mockRejectedValueOnce(
      new WebPushError('gone', 410, {}, '', SUBSCRIPTION.endpoint),
    );
    await (await service(true)).send(5, PAYLOAD);
    expect(subscriptions.delete).toHaveBeenCalledWith({
      id: 3,
      userId: 5,
      p256dh: 'key',
      auth: 'secret',
    });
  });

  it('should_keep_a_subscription_on_a_temporary_failure', async () => {
    send.mockRejectedValueOnce(
      new WebPushError('busy', 503, {}, '', SUBSCRIPTION.endpoint),
    );
    await (await service(true)).send(5, PAYLOAD);
    expect(subscriptions.delete).not.toHaveBeenCalled();
  });

  it('не отправляет напрямую при подключённом Telegram', async () => {
    subscriptions.query.mockResolvedValue([
      {
        userId: 5,
        accountId: 8,
        chatId: '123',
        pushEnabled: true,
      },
    ]);
    expect(await (await service(true)).send(5, PAYLOAD)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('старый worker получает нейтральные поля, личное содержимое вложено', async () => {
    send.mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    await (await service(true)).send(5, PAYLOAD);
    const payload = JSON.parse(send.mock.calls[0][1] as string) as Record<
      string,
      unknown
    >;
    expect(payload.title).toBe('ССИ');
    expect(payload.body).toBe('');
    expect(payload.link).toBe('/');
    expect(payload.notification).toEqual({ ...PAYLOAD, userId: 5 });
  });

  it('should_send_nothing_when_web_push_is_not_configured', async () => {
    await (await service(false)).send(5, PAYLOAD);
    expect(subscriptions.find).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('не считает принятый Push недоставленным при сбое записи статистики', async () => {
    send.mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    subscriptions.update.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    expect(await (await service(true)).send(5, PAYLOAD)).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('длинный дайджест не раздувает Push payload идентификаторами событий', async () => {
    send.mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    await (
      await service(true)
    ).send(5, {
      ...PAYLOAD,
      body: 'Текст '.repeat(1000),
      tag: 'digest-' + '123456-'.repeat(1000),
      link: '/messages/7',
    });
    expect(Buffer.byteLength(send.mock.calls[0][1] as string)).toBeLessThan(
      4000,
    );
  });
});
