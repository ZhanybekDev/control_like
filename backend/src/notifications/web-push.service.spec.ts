import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import webpush, { WebPushError } from 'web-push';
import { NotificationsConfig } from './notifications.config';
import { PushSubscription } from './push-subscription.entity';
import { WebPushService, isPushServiceEndpoint } from './web-push.service';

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

  beforeEach(() => jest.clearAllMocks());

  it('should_encrypt_to_every_browser_and_remember_the_success', async () => {
    send.mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    await (await service(true)).send(5, PAYLOAD);
    expect(send).toHaveBeenCalledWith(
      {
        endpoint: SUBSCRIPTION.endpoint,
        keys: { p256dh: 'key', auth: 'secret' },
      },
      JSON.stringify(PAYLOAD),
      expect.objectContaining({ topic: 'chat-30' }),
    );
    expect(subscriptions.update).toHaveBeenCalledWith(
      { id: 3 },
      { lastSuccessAt: expect.any(Date) as Date },
    );
  });

  it('should_forget_a_subscription_the_browser_dropped', async () => {
    send.mockRejectedValueOnce(
      new WebPushError('gone', 410, {}, '', SUBSCRIPTION.endpoint),
    );
    await (await service(true)).send(5, PAYLOAD);
    expect(subscriptions.delete).toHaveBeenCalledWith({ id: 3 });
  });

  it('should_keep_a_subscription_on_a_temporary_failure', async () => {
    send.mockRejectedValueOnce(
      new WebPushError('busy', 503, {}, '', SUBSCRIPTION.endpoint),
    );
    await (await service(true)).send(5, PAYLOAD);
    expect(subscriptions.delete).not.toHaveBeenCalled();
  });

  it('should_send_nothing_when_web_push_is_not_configured', async () => {
    await (await service(false)).send(5, PAYLOAD);
    expect(subscriptions.find).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
