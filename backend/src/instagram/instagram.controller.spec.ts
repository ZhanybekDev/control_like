import { ConflictException, Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { firstValueFrom, of, toArray } from 'rxjs';
import { InstagramController } from './instagram.controller';
import { InstagramService } from './instagram.service';
import { InstagramCredentialsService } from './instagram-credentials.service';
import { InstagramLoginService } from './instagram-login.service';
import { CredentialsKeyMissingError } from './credential-cipher';
import type { LoginEvent } from './instagram-login.types';

describe('InstagramController', () => {
  let controller: InstagramController;

  const instagram = {
    checkConnection: jest.fn(),
    getCookieValues: jest.fn(() => ({})),
    updateCookieValues: jest.fn(() => Promise.resolve()),
  };
  const credentials = {
    getStatus: jest.fn(() => ({
      username: 'ssi.gp.bot',
      hasPassword: true,
      hasTotp: false,
    })),
    update: jest.fn(() => Promise.resolve()),
  };
  const login = {
    isRunning: jest.fn(() => false),
    start: jest.fn(() => 'login-1'),
    stream: jest.fn(() => of()),
    attemptAutomatic: jest.fn(() => Promise.resolve()),
    resetGuards: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // clearAllMocks wipes recorded calls but keeps implementations, so every
    // stub is re-armed here or a rejection leaks into the next test.
    instagram.checkConnection.mockResolvedValue({
      status: 'ok',
      username: 'ssi.gp.bot',
    });
    credentials.update.mockResolvedValue(undefined);
    login.isRunning.mockReturnValue(false);
    login.start.mockReturnValue('login-1');
    login.stream.mockReturnValue(of());
    login.attemptAutomatic.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [InstagramController],
      providers: [
        { provide: InstagramService, useValue: instagram },
        { provide: InstagramCredentialsService, useValue: credentials },
        { provide: InstagramLoginService, useValue: login },
      ],
    }).compile();
    controller = module.get(InstagramController);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('status', () => {
    it('should_not_trigger_a_login_while_the_session_is_healthy', async () => {
      await controller.status();
      expect(login.attemptAutomatic).not.toHaveBeenCalled();
    });

    it('should_trigger_an_automatic_login_when_the_session_expired', async () => {
      instagram.checkConnection.mockResolvedValue({ status: 'expired' });
      await controller.status();
      expect(login.attemptAutomatic).toHaveBeenCalledTimes(1);
    });

    it('should_answer_without_waiting_for_the_login_to_finish', async () => {
      instagram.checkConnection.mockResolvedValue({ status: 'expired' });
      // A login that never settles: awaiting it would hold an ordinary
      // dashboard poll past nginx's read timeout and return a 504 instead.
      login.attemptAutomatic.mockReturnValue(new Promise(() => undefined));

      await expect(controller.status()).resolves.toEqual({ status: 'expired' });
    });

    it('should_log_a_failed_attempt_rather_than_leaving_it_unhandled', async () => {
      const logged = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const rejection = new Error('Instagram недоступен');
      instagram.checkConnection.mockResolvedValue({ status: 'expired' });
      login.attemptAutomatic.mockRejectedValue(rejection);

      await controller.status();
      await new Promise((resolve) => setImmediate(resolve));

      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining('Instagram недоступен'),
      );
    });

    it('should_keep_its_never_throws_contract_when_the_login_throws_synchronously', async () => {
      instagram.checkConnection.mockResolvedValue({ status: 'expired' });
      login.attemptAutomatic.mockImplementation(() =>
        Promise.reject(new Error('boom')),
      );
      await expect(controller.status()).resolves.toBeDefined();
    });
  });

  describe('startLogin', () => {
    it('should_return_the_attempt_id', () => {
      expect(controller.startLogin()).toEqual({ attemptId: 'login-1' });
    });

    it('should_clear_the_automatic_guards_before_starting', () => {
      controller.startLogin();
      // An admin who has just fixed the password must not wait out a cooldown
      // they did not cause.
      expect(login.resetGuards).toHaveBeenCalled();
      expect(login.resetGuards.mock.invocationCallOrder[0]).toBeLessThan(
        login.start.mock.invocationCallOrder[0],
      );
    });

    it('should_refuse_a_second_attempt_with_409', () => {
      login.isRunning.mockReturnValue(true);
      expect(() => controller.startLogin()).toThrow(ConflictException);
      expect(login.start).not.toHaveBeenCalled();
    });
  });

  describe('loginEvents', () => {
    it('should_wrap_each_event_for_sse', async () => {
      const event: LoginEvent = {
        attemptId: 'login-1',
        step: 'verify',
        state: 'done',
        terminal: true,
      };
      login.stream.mockReturnValue(of(event));

      const messages = await firstValueFrom(
        controller.loginEvents().pipe(toArray()),
      );
      expect(messages).toEqual([{ data: event }]);
    });
  });

  describe('updateCredentials', () => {
    it('should_answer_503_naming_the_env_var_when_the_key_is_missing', async () => {
      credentials.update.mockRejectedValue(new CredentialsKeyMissingError());

      await expect(
        controller.updateCredentials({ password: 'x' }),
      ).rejects.toThrow(/INSTAGRAM_CRED_KEY/);
    });

    it('should_return_booleans_and_never_the_submitted_values', async () => {
      const result = await controller.updateCredentials({ password: 'secret' });
      expect(JSON.stringify(result)).not.toContain('secret');
      expect(result).toEqual({
        username: 'ssi.gp.bot',
        hasPassword: true,
        hasTotp: false,
      });
    });
  });
});
