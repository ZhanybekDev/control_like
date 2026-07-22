import { Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { CredentialCipher } from './credential-cipher';
import { UpdateInstagramCredentialsDto } from './dto/update-credentials.dto';

const KEYS = {
  username: 'instagram.login.username',
  password: 'instagram.login.password',
  totpSeed: 'instagram.login.totp_seed',
} as const;

/** What the login flow needs. A field is null when it is not configured. */
export interface InstagramSecrets {
  username: string | null;
  password: string | null;
  totpSeed: string | null;
}

/** What the UI is allowed to know. Never carries a secret. */
export interface InstagramCredentialsStatus {
  username: string;
  hasPassword: boolean;
  hasTotp: boolean;
}

@Injectable()
export class InstagramCredentialsService {
  constructor(
    private readonly settings: SettingsService,
    private readonly cipher: CredentialCipher,
  ) {}

  /**
   * `SettingsService` has no delete, so a cleared field is stored as `''`.
   * Empty means absent everywhere — the login flow must never be handed an
   * empty password to try.
   */
  getStatus(): InstagramCredentialsStatus {
    return {
      username: this.settings.get(KEYS.username) ?? '',
      hasPassword: this.isSet(KEYS.password),
      hasTotp: this.isSet(KEYS.totpSeed),
    };
  }

  /**
   * Throws `CredentialsKeyMissingError` / `CredentialsKeyInvalidError` when the
   * key is unusable and `CredentialsUnreadableError` when a stored value cannot
   * be decrypted — none of which is collapsed into "not configured", because
   * each needs a different action from the admin.
   */
  getSecrets(): InstagramSecrets {
    return {
      username: this.settings.get(KEYS.username) || null,
      password: this.readSecret(KEYS.password),
      totpSeed: this.readSecret(KEYS.totpSeed),
    };
  }

  async update(dto: UpdateInstagramCredentialsDto): Promise<void> {
    const toSave: Record<string, string> = {};

    if (dto.username !== undefined) {
      toSave[KEYS.username] = dto.username.trim();
    }
    if (dto.password !== undefined) {
      toSave[KEYS.password] = this.writeSecret(dto.password);
    }
    if (dto.totpSeed !== undefined) {
      // Authenticator apps present the seed in spaced groups; store it bare.
      toSave[KEYS.totpSeed] = this.writeSecret(
        dto.totpSeed.replace(/\s+/g, ''),
      );
    }

    if (Object.keys(toSave).length === 0) return;
    await this.settings.setMany(toSave);
  }

  private isSet(key: string): boolean {
    return (this.settings.get(key) ?? '').length > 0;
  }

  private readSecret(key: string): string | null {
    const stored = this.settings.get(key);
    if (!stored) return null;
    return this.cipher.decrypt(stored);
  }

  // Encrypting happens before the write, so a key problem fails the request
  // instead of leaving a plaintext secret in the table.
  private writeSecret(value: string): string {
    return value.length === 0 ? '' : this.cipher.encrypt(value);
  }
}
