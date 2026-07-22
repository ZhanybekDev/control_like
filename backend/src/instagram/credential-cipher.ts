import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ENV_VAR = 'INSTAGRAM_CRED_KEY';
const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The key is absent from the environment. */
export class CredentialsKeyMissingError extends Error {
  constructor() {
    super(
      `${ENV_VAR} is not set — Instagram credentials cannot be read or written. Generate one with: openssl rand -base64 ${KEY_BYTES}`,
    );
    this.name = 'CredentialsKeyMissingError';
  }
}

/** The key is present but unusable. */
export class CredentialsKeyInvalidError extends Error {
  constructor(actualBytes: number) {
    super(
      `${ENV_VAR} must decode to exactly ${KEY_BYTES} bytes (got ${actualBytes}). Generate one with: openssl rand -base64 ${KEY_BYTES}`,
    );
    this.name = 'CredentialsKeyInvalidError';
  }
}

/**
 * A stored credential could not be decrypted — the key was rotated or the
 * ciphertext is damaged. Deliberately distinct from "no credential stored":
 * one needs the old key back, the other needs someone to type a password.
 */
export class CredentialsUnreadableError extends Error {
  constructor() {
    super(
      `A stored Instagram credential could not be decrypted. Either ${ENV_VAR} changed or the stored value is corrupted — re-enter the credentials to overwrite them.`,
    );
    this.name = 'CredentialsUnreadableError';
  }
}

/**
 * AES-256-GCM for the Instagram credentials at rest.
 *
 * The key is resolved lazily, inside encrypt/decrypt rather than in the
 * constructor: `deploy.sh` never writes the server `.env`, so a boot-time
 * `getOrThrow` would crash-loop the backend on the first deploy of this feature.
 * A backend with no key and no stored credentials boots and serves every other
 * route; only the credentials paths fail, and they fail loudly.
 */
@Injectable()
export class CredentialCipher {
  constructor(private readonly config: ConfigService) {}

  encrypt(plaintext: string): string {
    const key = this.key();
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);

    return [
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  decrypt(stored: string): string {
    const key = this.key();
    const parts = stored.split(':');
    if (parts.length !== 3) {
      throw new CredentialsUnreadableError();
    }

    const [ivPart, tagPart, dataPart] = parts;
    const iv = Buffer.from(ivPart, 'base64');
    const tag = Buffer.from(tagPart, 'base64');
    const ciphertext = Buffer.from(dataPart, 'base64');
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
      throw new CredentialsUnreadableError();
    }

    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      // GCM authentication failed: wrong key, or the ciphertext was tampered
      // with. The cause is not distinguishable and the remedy is the same.
      throw new CredentialsUnreadableError();
    }
  }

  /**
   * True when the key is present and usable — lets callers report "the feature
   * is not configured" without provoking an exception they would only swallow.
   */
  isConfigured(): boolean {
    try {
      this.key();
      return true;
    } catch {
      return false;
    }
  }

  private key(): Buffer {
    const raw = this.config.get<string>(ENV_VAR);
    if (!raw || raw.trim().length === 0) {
      throw new CredentialsKeyMissingError();
    }

    const key = Buffer.from(raw.trim(), 'base64');
    if (key.length !== KEY_BYTES) {
      throw new CredentialsKeyInvalidError(key.length);
    }
    return key;
  }
}
