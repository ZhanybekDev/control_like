import {
  BadGatewayException,
  Logger,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SettingsService } from '../settings/settings.service';
import {
  CredentialCipher,
  CredentialsKeyMissingError,
  CredentialsUnreadableError,
} from '../instagram/credential-cipher';
import { InstagramGraphClient } from './instagram-graph.client';
import {
  InstagramGraphNotConfiguredException,
  InstagramGraphRequestError,
  InstagramGraphTokenInvalidException,
} from './instagram-graph.errors';
import { InstagramGraphTokenService } from './instagram-graph-token.service';

const TOKEN = 'IGAA-long-lived-token-0001';
const NOW = new Date('2026-11-08T04:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

describe('InstagramGraphTokenService', () => {
  let service: InstagramGraphTokenService;
  const store = new Map<string, string>();

  const settings = {
    get: jest.fn((key: string) => store.get(key) ?? null),
    set: jest.fn((key: string, value: string) => {
      store.set(key, value);
      return Promise.resolve();
    }),
    setMany: jest.fn((values: Record<string, string>) => {
      for (const [key, value] of Object.entries(values)) store.set(key, value);
      return Promise.resolve();
    }),
  };
  // Обратимый двойник: настоящая криптография проверена в credential-cipher.spec.
  const cipher = {
    encrypt: jest.fn((value: string) => `enc(${value})`),
    decrypt: jest.fn((stored: string) => {
      const match = /^enc\((.*)\)$/.exec(stored);
      if (!match) throw new CredentialsUnreadableError();
      return match[1];
    }),
  };
  const client = {
    getMe: jest.fn(),
    refreshToken: jest.fn(),
  };

  const stored = (values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) store.set(key, value);
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    store.clear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstagramGraphTokenService,
        { provide: SettingsService, useValue: settings },
        { provide: CredentialCipher, useValue: cipher },
        { provide: InstagramGraphClient, useValue: client },
      ],
    }).compile();
    service = module.get(InstagramGraphTokenService);
  });

  describe('save', () => {
    it('should_store_the_token_encrypted_with_the_account_from_me', async () => {
      store.set('subscription.target_username', '@SSI.gp.kg');
      client.getMe.mockResolvedValue({ userId: '1784', username: 'ssi.gp.kg' });

      const status = await service.save(TOKEN, NOW);

      expect(client.getMe).toHaveBeenCalledWith(TOKEN);
      expect(store.get('instagram.graph.token')).toBe(`enc(${TOKEN})`);
      expect([...store.values()]).not.toContain(TOKEN);
      expect(status).toMatchObject({
        configured: true,
        userId: '1784',
        username: 'ssi.gp.kg',
        tokenRefreshedAt: NOW.toISOString(),
        // Срок токена из App Dashboard неизвестен до первого продления.
        tokenExpiresAt: null,
      });
    });

    it('should_reject_a_token_of_another_account', async () => {
      store.set('subscription.target_username', 'ssi.gp.kg');
      client.getMe.mockResolvedValue({ userId: '9', username: 'someone.else' });

      const error = await service.save(TOKEN, NOW).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toContain('@someone.else');
      expect((error as Error).message).toContain('@ssi.gp.kg');
      expect(settings.setMany).not.toHaveBeenCalled();
    });

    // Недействительный токен при сохранении — ошибка ввода администратора, а
    // не недоступность сервиса.
    it('should_answer_400_with_the_graph_text_for_an_invalid_token', async () => {
      client.getMe.mockRejectedValue(
        new InstagramGraphTokenInvalidException('Invalid OAuth access token'),
      );

      const error = await service.save(TOKEN, NOW).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toContain('Invalid OAuth access token');
      expect(settings.setMany).not.toHaveBeenCalled();
    });

    it('should_pass_other_graph_failures_through', async () => {
      client.getMe.mockRejectedValue(new InstagramGraphRequestError('down'));

      await expect(service.save(TOKEN, NOW)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(settings.setMany).not.toHaveBeenCalled();
    });

    // Голая ошибка шифра дала бы 500 — это проблема развёртывания, а не запроса.
    it('should_answer_503_when_the_cipher_key_is_missing', async () => {
      cipher.encrypt.mockImplementationOnce(() => {
        throw new CredentialsKeyMissingError();
      });

      const error = await service.save(TOKEN, NOW).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as Error).message).toContain('INSTAGRAM_CRED_KEY');
      expect(client.getMe).not.toHaveBeenCalled();
    });

    it('should_clear_the_previous_errors_for_a_new_token', async () => {
      stored({
        'instagram.graph.last_error': 'старый токен отозван',
        'instagram.graph.refresh_error': 'продление не удалось',
      });
      client.getMe.mockResolvedValue({ userId: '1', username: 'ssi.gp.kg' });

      const status = await service.save(TOKEN, NOW);

      expect(status.lastError).toBeNull();
      expect(status.refreshError).toBeNull();
    });
  });

  describe('requireToken', () => {
    it('should_return_the_decrypted_token', () => {
      stored({ 'instagram.graph.token': `enc(${TOKEN})` });
      expect(service.requireToken()).toBe(TOKEN);
    });

    it('should_report_not_configured_with_a_code', () => {
      let error: unknown;
      try {
        service.requireToken();
      } catch (e) {
        error = e;
      }

      expect(error).toBeInstanceOf(InstagramGraphNotConfiguredException);
      expect(
        (error as InstagramGraphNotConfiguredException).getResponse(),
      ).toMatchObject({ code: 'INSTAGRAM_GRAPH_NOT_CONFIGURED' });
    });

    it('should_answer_503_asking_to_reenter_an_unreadable_token', () => {
      stored({ 'instagram.graph.token': 'garbage' });

      expect(() => service.requireToken()).toThrow(ServiceUnavailableException);
      expect(() => service.requireToken()).toThrow(/Вставьте токен заново/);
    });
  });

  describe('getStatus', () => {
    // Статус показывается и при сменённом ключе: токен он не расшифровывает.
    it('should_not_decrypt_the_token', () => {
      stored({
        'instagram.graph.token': 'unreadable',
        'instagram.graph.username': 'ssi.gp.kg',
        'instagram.graph.last_sync_at': NOW.toISOString(),
      });

      const status = service.getStatus();

      expect(cipher.decrypt).not.toHaveBeenCalled();
      expect(status).toEqual({
        configured: true,
        userId: null,
        username: 'ssi.gp.kg',
        tokenRefreshedAt: null,
        tokenExpiresAt: null,
        lastSyncAt: NOW.toISOString(),
        lastError: null,
        refreshError: null,
      });
    });
  });

  describe('refreshIfDue', () => {
    const HOUR_MS = 60 * 60 * 1000;
    const SIXTY_DAYS_S = 60 * 24 * 60 * 60;
    // Токен вставлен `ageMs` назад; `expiresKnown` — продлевался ли он уже
    // (только тогда срок известен).
    const tokenAged = (ageMs: number, expiresKnown: boolean) =>
      stored({
        'instagram.graph.token': `enc(${TOKEN})`,
        'instagram.graph.token_refreshed_at': new Date(
          NOW.getTime() - ageMs,
        ).toISOString(),
        'instagram.graph.token_expires_at': expiresKnown
          ? '2026-12-20T00:00:00.000Z'
          : '',
      });

    beforeEach(() => {
      client.refreshToken.mockResolvedValue({
        accessToken: 'NEW-TOKEN',
        expiresIn: SIXTY_DAYS_S,
      });
    });

    // Meta не продлевает токен моложе суток.
    it('should_not_refresh_a_just_saved_token_younger_than_a_day', async () => {
      tokenAged(DAY_MS - HOUR_MS, false);

      await expect(service.refreshIfDue(NOW)).resolves.toBe('not-due');
      expect(client.refreshToken).not.toHaveBeenCalled();
    });

    // Вставленный токен мог быть сгенерирован давно: первое продление — в
    // ближайшую ночь после суток, а не через неделю.
    it('should_refresh_a_saved_token_once_it_is_a_day_old', async () => {
      tokenAged(DAY_MS, false);

      await expect(service.refreshIfDue(NOW)).resolves.toBe('refreshed');
      expect(service.getStatus().tokenExpiresAt).toBe(
        new Date(NOW.getTime() + 60 * DAY_MS).toISOString(),
      );
    });

    it('should_wait_a_week_between_later_refreshes', async () => {
      tokenAged(7 * DAY_MS - HOUR_MS, true);

      await expect(service.refreshIfDue(NOW)).resolves.toBe('not-due');
      expect(client.refreshToken).not.toHaveBeenCalled();
    });

    it('should_clear_a_previous_refresh_error_on_success', async () => {
      tokenAged(7 * DAY_MS, true);
      stored({ 'instagram.graph.refresh_error': 'вчера не вышло' });

      await expect(service.refreshIfDue(NOW)).resolves.toBe('refreshed');
      expect(service.getStatus().refreshError).toBeNull();
    });

    it('should_leave_a_recently_refreshed_token_alone', async () => {
      tokenAged(6 * DAY_MS, true);

      await expect(service.refreshIfDue(NOW)).resolves.toBe('not-due');
      expect(client.refreshToken).not.toHaveBeenCalled();
    });

    it('should_refresh_a_week_old_token_and_record_its_expiry', async () => {
      tokenAged(7 * DAY_MS, true);

      await expect(service.refreshIfDue(NOW)).resolves.toBe('refreshed');

      expect(client.refreshToken).toHaveBeenCalledWith(TOKEN);
      expect(store.get('instagram.graph.token')).toBe('enc(NEW-TOKEN)');
      expect(service.getStatus()).toMatchObject({
        tokenRefreshedAt: NOW.toISOString(),
        tokenExpiresAt: new Date(NOW.getTime() + 60 * DAY_MS).toISOString(),
      });
    });

    it('should_keep_the_old_token_when_graph_refuses', async () => {
      stored({
        'instagram.graph.token': `enc(${TOKEN})`,
        'instagram.graph.token_refreshed_at': '2026-01-01T00:00:00.000Z',
      });
      client.refreshToken.mockRejectedValue(
        new InstagramGraphRequestError('refresh failed'),
      );

      await expect(service.refreshIfDue(NOW)).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
      expect(store.get('instagram.graph.token')).toBe(`enc(${TOKEN})`);
      // Ошибку продления пишет сам сервис, отдельно от ошибки опроса.
      expect(service.getStatus()).toMatchObject({
        refreshError: 'Instagram API: refresh failed',
        lastError: null,
      });
    });

    it('should_rethrow_the_refresh_failure_even_if_it_cannot_be_recorded', async () => {
      stored({
        'instagram.graph.token': `enc(${TOKEN})`,
        'instagram.graph.token_refreshed_at': '2026-01-01T00:00:00.000Z',
      });
      const failure = new InstagramGraphRequestError('refresh failed');
      client.refreshToken.mockRejectedValue(failure);
      settings.set.mockRejectedValueOnce(new Error('db down'));
      const log = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(service.refreshIfDue(NOW)).rejects.toBe(failure);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('db down'));
      log.mockRestore();
    });
  });

  // Сохранение и продление идут по очереди: продление, начатое со старым
  // токеном, не может записать ни продлённый старый токен, ни ошибку его
  // продления поверх токена, который администратор вставил в этот момент.
  describe('save during a refresh', () => {
    const OLD = 'IGAA-old-token-000000000';
    const ADMIN = 'IGAA-admin-new-token-0000';

    const deferred = <T>() => {
      let resolve: (value: T) => void = () => undefined;
      let reject: (reason: unknown) => void = () => undefined;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
    // Даёт выполниться всем уже готовым продолжениям промисов.
    const flush = () => new Promise((resolve) => setImmediate(resolve));

    beforeEach(() => {
      stored({
        'instagram.graph.token': `enc(${OLD})`,
        'instagram.graph.token_refreshed_at': new Date(
          NOW.getTime() - 8 * DAY_MS,
        ).toISOString(),
        'instagram.graph.token_expires_at': '2026-12-01T00:00:00.000Z',
      });
      client.getMe.mockResolvedValue({ userId: '1', username: 'ssi.gp.kg' });
    });

    it('should_wait_for_a_running_refresh_and_keep_the_admin_token', async () => {
      const graph = deferred<{ accessToken: string; expiresIn: number }>();
      client.refreshToken.mockReturnValue(graph.promise);

      const refresh = service.refreshIfDue(NOW);
      const save = service.save(ADMIN, NOW);
      await flush();
      // Сохранение не начало проверку, пока продление не закончилось.
      expect(client.getMe).not.toHaveBeenCalled();

      graph.resolve({ accessToken: 'REFRESHED-OLD', expiresIn: 5184000 });
      await expect(refresh).resolves.toBe('refreshed');
      const status = await save;

      expect(client.refreshToken).toHaveBeenCalledWith(OLD);
      expect(store.get('instagram.graph.token')).toBe(`enc(${ADMIN})`);
      expect(status).toMatchObject({
        refreshError: null,
        tokenExpiresAt: null,
      });
    });

    it('should_not_let_a_slow_refresh_write_land_after_the_admin_token', async () => {
      client.refreshToken.mockResolvedValue({
        accessToken: 'REFRESHED-OLD',
        expiresIn: 5184000,
      });
      const write = deferred<void>();
      const writeMany = settings.setMany.getMockImplementation()!;
      settings.setMany.mockImplementationOnce(async (values) => {
        await write.promise;
        return writeMany(values);
      });

      const refresh = service.refreshIfDue(NOW);
      const save = service.save(ADMIN, NOW);
      await flush();
      expect(client.getMe).not.toHaveBeenCalled();

      write.resolve();
      await refresh;
      await save;

      expect(store.get('instagram.graph.token')).toBe(`enc(${ADMIN})`);
    });

    it('should_not_leave_a_refresh_error_of_the_old_token_on_the_new_one', async () => {
      const graph = deferred<{ accessToken: string; expiresIn: number }>();
      client.refreshToken.mockReturnValue(graph.promise);

      const refresh = service.refreshIfDue(NOW);
      const save = service.save(ADMIN, NOW);
      await flush();
      // Сохранение ждёт в очереди и ещё не проверяет новый токен.
      expect(client.getMe).not.toHaveBeenCalled();

      graph.reject(
        new InstagramGraphTokenInvalidException('old token revoked'),
      );
      await expect(refresh).rejects.toBeInstanceOf(
        InstagramGraphTokenInvalidException,
      );
      // Упавшее продление не заклинило очередь: сохранение прошло.
      const status = await save;

      expect(store.get('instagram.graph.token')).toBe(`enc(${ADMIN})`);
      expect(status.refreshError).toBeNull();
      // Снимок save() мог опередить запись ошибки — проверяем итоговое
      // состояние хранилища, а не только ответ.
      expect(service.getStatus().refreshError).toBeNull();
    });
  });

  describe('recordSync', () => {
    // Ошибку продления стирают только успешное продление и новый токен — иначе
    // итог опроса в 04:15 спрятал бы ночной сбой продления.
    it('should_not_clear_a_refresh_error_on_a_successful_sync', async () => {
      stored({ 'instagram.graph.refresh_error': 'права приложения отозваны' });

      await service.recordSync({ status: 'ok' }, NOW);
      await service.recordSync({ status: 'failed', error: 'лимит' }, NOW);

      expect(service.getStatus().refreshError).toBe(
        'права приложения отозваны',
      );
    });

    it('should_stamp_the_time_and_clear_the_error_on_success', async () => {
      stored({ 'instagram.graph.last_error': 'было' });

      await service.recordSync({ status: 'ok' }, NOW);

      expect(service.getStatus()).toMatchObject({
        lastSyncAt: NOW.toISOString(),
        lastError: null,
      });
    });

    it('should_stamp_the_time_and_keep_the_error_of_a_partial_run', async () => {
      await service.recordSync({ status: 'partial', error: '1 пост' }, NOW);

      expect(service.getStatus()).toMatchObject({
        lastSyncAt: NOW.toISOString(),
        lastError: '1 пост',
      });
    });

    // Прерванный прогон не сдвигает время последней синхронизации.
    it('should_keep_the_last_sync_time_of_an_aborted_run', async () => {
      stored({ 'instagram.graph.last_sync_at': '2026-11-07T00:00:00.000Z' });

      await service.recordSync({ status: 'failed', error: 'лимит' }, NOW);

      expect(service.getStatus()).toMatchObject({
        lastSyncAt: '2026-11-07T00:00:00.000Z',
        lastError: 'лимит',
      });
    });
  });
});
