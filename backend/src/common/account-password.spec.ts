import {
  decryptAccountPassword,
  encryptAccountPassword,
} from './account-password';

describe('account password encryption', () => {
  beforeEach(() => {
    process.env.ACCOUNT_PASSWORD_KEY = Buffer.alloc(32, 7).toString('base64');
  });

  it('encrypts passwords with authenticated randomized encryption', () => {
    const encrypted = encryptAccountPassword('chosen password');
    expect(encrypted).not.toContain('chosen password');
    expect(decryptAccountPassword(encrypted)).toBe('chosen password');
    expect(encryptAccountPassword('chosen password')).not.toBe(encrypted);
  });

  it('rejects a damaged ciphertext', () => {
    const encrypted = encryptAccountPassword('secret');
    const parts = encrypted.split(':');
    parts[1] = Buffer.alloc(16).toString('base64');
    expect(() => decryptAccountPassword(parts.join(':'))).toThrow();
  });

  it('refuses to store a password without a valid key', () => {
    delete process.env.ACCOUNT_PASSWORD_KEY;
    expect(() => encryptAccountPassword('secret')).toThrow(
      'ACCOUNT_PASSWORD_KEY',
    );
    process.env.ACCOUNT_PASSWORD_KEY = 'invalid';
    expect(() => encryptAccountPassword('secret')).toThrow(
      'ACCOUNT_PASSWORD_KEY',
    );
  });
});
