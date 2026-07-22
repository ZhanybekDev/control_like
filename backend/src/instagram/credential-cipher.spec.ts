import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import {
  CredentialCipher,
  CredentialsKeyInvalidError,
  CredentialsKeyMissingError,
  CredentialsUnreadableError,
} from './credential-cipher';

const KEY = randomBytes(32).toString('base64');
const OTHER_KEY = randomBytes(32).toString('base64');

async function cipherWith(key: string | undefined): Promise<CredentialCipher> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      CredentialCipher,
      { provide: ConfigService, useValue: { get: () => key } },
    ],
  }).compile();
  return module.get(CredentialCipher);
}

describe('CredentialCipher', () => {
  it('should_round_trip_a_secret', async () => {
    const cipher = await cipherWith(KEY);
    expect(cipher.decrypt(cipher.encrypt('tehvcT5='))).toBe('tehvcT5=');
  });

  it('should_produce_a_different_ciphertext_each_time', async () => {
    const cipher = await cipherWith(KEY);
    // A fresh IV per call, so identical passwords do not look identical at rest.
    expect(cipher.encrypt('same')).not.toBe(cipher.encrypt('same'));
  });

  it('should_never_contain_the_plaintext', async () => {
    const cipher = await cipherWith(KEY);
    expect(cipher.encrypt('hunter2')).not.toContain('hunter2');
  });

  it('should_reject_a_tampered_ciphertext', async () => {
    const cipher = await cipherWith(KEY);
    const [iv, tag, data] = cipher.encrypt('secret').split(':');
    const flipped = Buffer.from(data, 'base64');
    flipped[0] ^= 0xff;
    expect(() =>
      cipher.decrypt([iv, tag, flipped.toString('base64')].join(':')),
    ).toThrow(CredentialsUnreadableError);
  });

  it('should_reject_a_malformed_stored_value', async () => {
    const cipher = await cipherWith(KEY);
    expect(() => cipher.decrypt('not-a-ciphertext')).toThrow(
      CredentialsUnreadableError,
    );
  });

  it('should_reject_a_value_encrypted_under_another_key', async () => {
    const stored = (await cipherWith(OTHER_KEY)).encrypt('secret');
    const cipher = await cipherWith(KEY);
    // A rotated key must be distinguishable from "nothing stored".
    expect(() => cipher.decrypt(stored)).toThrow(CredentialsUnreadableError);
  });

  it('should_not_throw_at_construction_when_the_key_is_absent', async () => {
    // The backend must boot without the key: deploy.sh never writes the server
    // .env, so a construction-time throw would crash-loop the container.
    await expect(cipherWith(undefined)).resolves.toBeDefined();
  });

  it('should_throw_only_when_a_secret_is_actually_handled', async () => {
    const cipher = await cipherWith(undefined);
    expect(() => cipher.encrypt('x')).toThrow(CredentialsKeyMissingError);
    expect(() => cipher.decrypt('a:b:c')).toThrow(CredentialsKeyMissingError);
    expect(cipher.isConfigured()).toBe(false);
  });

  it('should_reject_a_key_of_the_wrong_length', async () => {
    const cipher = await cipherWith(randomBytes(16).toString('base64'));
    expect(() => cipher.encrypt('x')).toThrow(CredentialsKeyInvalidError);
    expect(cipher.isConfigured()).toBe(false);
  });

  it('should_report_configured_for_a_usable_key', async () => {
    expect((await cipherWith(KEY)).isConfigured()).toBe(true);
  });

  it('should_name_the_env_var_in_every_key_error', async () => {
    const missing = await cipherWith(undefined);
    const invalid = await cipherWith('c2hvcnQ=');
    expect(() => missing.encrypt('x')).toThrow(/INSTAGRAM_CRED_KEY/);
    expect(() => invalid.encrypt('x')).toThrow(/INSTAGRAM_CRED_KEY/);
  });
});
