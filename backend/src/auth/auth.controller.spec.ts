import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  WebPushService,
  browserBindingHash,
} from '../notifications/web-push.service';

const token = 'a'.repeat(43);
describe('AuthController — отзыв Push при выходе', () => {
  const push = { revokeBrowser: jest.fn() };
  const response = { clearCookie: jest.fn() };
  const controller = new AuthController(
    {} as AuthService,
    new ConfigService({ NODE_ENV: 'production', JWT_EXPIRES_IN: '3600' }),
    push as unknown as WebPushService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    push.revokeBrowser.mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  it('отзывает только браузер, даже без действующей JWT-сессии', async () => {
    expect(
      await controller.logout(
        { cookies: { push_browser: token } } as Request,
        response as unknown as Response,
      ),
    ).toEqual({ success: true });
    expect(push.revokeBrowser).toHaveBeenCalledWith(browserBindingHash(token));
    expect(response.clearCookie).toHaveBeenCalledWith(
      'access_token',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
      }),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(
      'push_browser',
      expect.anything(),
    );
  });
  it('не оставляет cookie сессии при недоступной базе подписок', async () => {
    push.revokeBrowser.mockRejectedValue(new Error('database unavailable'));
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    expect(
      await controller.logout(
        { cookies: { push_browser: token } } as Request,
        response as unknown as Response,
      ),
    ).toEqual({ success: true });
    expect(response.clearCookie).toHaveBeenCalledWith(
      'access_token',
      expect.anything(),
    );
    expect(log).toHaveBeenCalled();
  });
});
