import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ZoomCredentialsService } from './zoom-credentials.service';
import { ZoomApiError, ZoomNotConfiguredException } from './zoom.errors';

describe('ZoomCredentialsService', () => {
  const store = new Map<string, string>();
  const settings = {
    get: jest.fn((key: string) => store.get(key) ?? null),
    setMany: jest.fn((values: Record<string, string>) => {
      for (const [key, value] of Object.entries(values)) store.set(key, value);
      return Promise.resolve();
    }),
  };
  const cipher = {
    encrypt: jest.fn((plain: string) => `enc(${plain})`),
    decrypt: jest.fn((stored: string) => stored.slice(4, -1)),
  };
  const client = { getMe: jest.fn() };
  let service: ZoomCredentialsService;

  beforeEach(() => {
    store.clear();
    jest.clearAllMocks();
    service = new ZoomCredentialsService(
      settings as never,
      cipher as never,
      client as never,
    );
  });

  const INPUT = { accountId: 'ACC', clientId: 'CID', clientSecret: 'SECRET' };

  it('should_store_the_secret_encrypted_and_never_show_it', async () => {
    client.getMe.mockResolvedValue({ email: 'admin@ssi.kg' });

    const status = await service.save(INPUT);

    expect(client.getMe).toHaveBeenCalledWith(INPUT);
    expect(store.get('zoom.client_secret')).toBe('enc(SECRET)');
    expect(status).toEqual({
      configured: true,
      accountId: 'ACC',
      clientId: 'CID',
      lastError: null,
    });
    expect(JSON.stringify(status)).not.toContain('SECRET');
    expect(service.requireCredentials()).toEqual(INPUT);
  });

  it('should_refuse_keys_zoom_rejects_and_keep_nothing', async () => {
    client.getMe.mockRejectedValue(
      new ZoomApiError(
        400,
        'invalid_client',
        'Invalid client_id or client_secret',
      ),
    );

    await expect(service.save(INPUT)).rejects.toThrow(
      new BadRequestException(
        'Zoom отклонил ключи: Invalid client_id or client_secret',
      ),
    );
    expect(settings.setMany).not.toHaveBeenCalled();
    expect(service.getStatus().configured).toBe(false);
  });

  it('should_say_zoom_is_not_connected_until_keys_are_saved', () => {
    expect(() => service.requireCredentials()).toThrow(
      ZoomNotConfiguredException,
    );
  });

  it('should_say_zoom_is_unavailable_rather_than_fail_with_500', async () => {
    client.getMe.mockRejectedValue(
      new ZoomApiError(0, null, 'Zoom недоступен: timeout'),
    );

    await expect(service.save(INPUT)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(settings.setMany).not.toHaveBeenCalled();
  });
});
