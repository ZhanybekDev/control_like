import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SettingsService } from '../settings/settings.service';
import {
  CredentialCipher,
  CredentialsUnreadableError,
} from './credential-cipher';
import { InstagramCredentialsService } from './instagram-credentials.service';

const PASSWORD = 'tehvcT5=';
const SEED = 'JBSWY3DPEHPK3PXP';

describe('InstagramCredentialsService', () => {
  let service: InstagramCredentialsService;
  const store = new Map<string, string>();

  const settings = {
    get: jest.fn((key: string) => store.get(key) ?? null),
    setMany: jest.fn((values: Record<string, string>) => {
      for (const [key, value] of Object.entries(values)) store.set(key, value);
      return Promise.resolve();
    }),
  };
  // A reversible stand-in: the real crypto is covered by credential-cipher.spec.
  const cipher = {
    encrypt: jest.fn((value: string) => `enc(${value})`),
    decrypt: jest.fn((stored: string) => {
      const match = /^enc\((.*)\)$/.exec(stored);
      if (!match) throw new CredentialsUnreadableError();
      return match[1];
    }),
    isConfigured: jest.fn(() => true),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    store.clear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstagramCredentialsService,
        { provide: SettingsService, useValue: settings },
        { provide: CredentialCipher, useValue: cipher },
      ],
    }).compile();
    service = module.get(InstagramCredentialsService);
  });

  describe('update', () => {
    it('should_store_secrets_encrypted_and_the_username_in_clear', async () => {
      await service.update({ username: 'ssi.gp.bot', password: PASSWORD });

      expect(store.get('instagram.login.username')).toBe('ssi.gp.bot');
      // The stored value went through the cipher; that it is unreadable is
      // credential-cipher.spec's job to prove, not this stub's.
      expect(store.get('instagram.login.password')).toBe(`enc(${PASSWORD})`);
      expect(cipher.encrypt).toHaveBeenCalledWith(PASSWORD);
    });

    it('should_leave_an_omitted_field_untouched', async () => {
      await service.update({ username: 'ssi.gp.bot', password: PASSWORD });
      await service.update({ username: 'renamed' });

      expect(store.get('instagram.login.username')).toBe('renamed');
      expect(store.get('instagram.login.password')).toBe(`enc(${PASSWORD})`);
    });

    it('should_clear_a_field_given_an_empty_string', async () => {
      await service.update({ password: PASSWORD });
      await service.update({ password: '' });

      expect(store.get('instagram.login.password')).toBe('');
      expect(service.getStatus().hasPassword).toBe(false);
      expect(service.getSecrets().password).toBeNull();
    });

    it('should_strip_the_spacing_authenticator_apps_add_to_a_seed', async () => {
      await service.update({ totpSeed: 'JBSW Y3DP EHPK 3PXP' });
      expect(cipher.encrypt).toHaveBeenCalledWith(SEED);
    });

    it('should_write_nothing_when_the_payload_is_empty', async () => {
      await service.update({});
      expect(settings.setMany).not.toHaveBeenCalled();
    });

    it('should_not_write_when_encryption_fails', async () => {
      cipher.encrypt.mockImplementationOnce(() => {
        throw new Error('no key');
      });
      await expect(service.update({ password: PASSWORD })).rejects.toThrow();
      // The plaintext must not land in the table as a consolation prize.
      expect(settings.setMany).not.toHaveBeenCalled();
    });
  });

  describe('getStatus', () => {
    it('should_report_booleans_and_never_a_secret', async () => {
      await service.update({
        username: 'ssi.gp.bot',
        password: PASSWORD,
        totpSeed: SEED,
      });

      const status = service.getStatus();
      expect(status).toEqual({
        username: 'ssi.gp.bot',
        hasPassword: true,
        hasTotp: true,
      });
      expect(JSON.stringify(status)).not.toContain(PASSWORD);
      expect(JSON.stringify(status)).not.toContain(SEED);
    });

    it('should_report_absent_for_a_backend_with_nothing_stored', () => {
      expect(service.getStatus()).toEqual({
        username: '',
        hasPassword: false,
        hasTotp: false,
      });
    });
  });

  describe('getSecrets', () => {
    it('should_decrypt_what_it_returns', async () => {
      await service.update({ username: 'ssi.gp.bot', password: PASSWORD });
      expect(service.getSecrets()).toEqual({
        username: 'ssi.gp.bot',
        password: PASSWORD,
        totpSeed: null,
      });
    });

    it('should_surface_an_undecryptable_value_rather_than_calling_it_absent', () => {
      store.set('instagram.login.password', 'garbage-from-an-old-key');
      // "Not configured" and "key rotated" need different fixes, so they must
      // not collapse into the same answer.
      expect(() => service.getSecrets()).toThrow(CredentialsUnreadableError);
    });
  });

  it('should_never_log_a_secret', async () => {
    const spy = jest.spyOn(Logger.prototype, 'log');
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const error = jest.spyOn(Logger.prototype, 'error');

    await service.update({ password: PASSWORD, totpSeed: SEED });
    service.getStatus();

    for (const call of [
      ...spy.mock.calls,
      ...warn.mock.calls,
      ...error.mock.calls,
    ]) {
      const line = JSON.stringify(call);
      expect(line).not.toContain(PASSWORD);
      expect(line).not.toContain(SEED);
    }
  });
});
