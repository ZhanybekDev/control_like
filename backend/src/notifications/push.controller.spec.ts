import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { PushController } from './push.controller';
import { browserBindingHash, WebPushService } from './web-push.service';

it('параллельные первые регистрации согласованы при обратном порядке ответов', async () => {
  let storedBinding: string | null = null;
  let releaseFirst!: () => void;
  let entered!: () => void;
  const pending = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let calls = 0;
  const push = {
    subscribe: jest.fn(
      async (_user: number, _input: unknown, binding: string) => {
        storedBinding = binding;
        if (++calls === 1) {
          entered();
          await pending;
        }
      },
    ),
    state: jest.fn((_user: number, binding: string) =>
      Promise.resolve({
        notificationsEnabled: storedBinding !== null,
        browserSubscribed: storedBinding === binding,
      }),
    ),
    revokeBrowser: jest.fn((binding: string) => {
      if (storedBinding === binding) storedBinding = null;
      return Promise.resolve();
    }),
  };
  const controller = new PushController(
    push as unknown as WebPushService,
    new ConfigService({ JWT_SECRET: 'test-secret', NODE_ENV: 'production' }),
  );
  let cookie = '';
  const response = {
    cookie: (_name: string, value: string) => {
      cookie = value;
    },
  } as Response;
  const request = { cookies: {} } as Request;
  const dto = {
    expectedUserId: 5,
    endpoint: 'https://fcm.googleapis.com/fcm/send/existing',
    keys: { p256dh: 'key', auth: 'secret' },
  };
  const first = controller.subscribe(
    { id: 5 } as never,
    dto,
    'Chrome',
    request,
    response,
  );
  await started;
  await controller.subscribe(
    { id: 5 } as never,
    dto,
    'Chrome',
    request,
    response,
  );
  releaseFirst();
  await first;
  expect(
    await controller.state(
      { id: 5 } as never,
      { cookies: { push_browser: cookie } } as Request,
    ),
  ).toEqual({
    notificationsEnabled: true,
    browserSubscribed: true,
  });
  await push.revokeBrowser(browserBindingHash(cookie)!);
  expect(storedBinding).toBeNull();
});

it('старая вкладка A не может отписать B с новой cookie', async () => {
  const push = { unsubscribe: jest.fn() };
  const controller = new PushController(
    push as unknown as WebPushService,
    new ConfigService(),
  );
  await expect(
    controller.unsubscribe({ id: 2 } as never, { expectedUserId: 1 }, {
      cookies: {},
    } as Request),
  ).rejects.toThrow('Аккаунт в этом браузере изменился');
  expect(push.unsubscribe).not.toHaveBeenCalled();
});
