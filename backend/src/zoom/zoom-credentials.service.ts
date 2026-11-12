import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { CredentialCipher } from '../instagram/credential-cipher';
import { ZoomClient, type ZoomCredentials } from './zoom.client';
import { ZoomApiError, ZoomNotConfiguredException } from './zoom.errors';

const KEYS = {
  accountId: 'zoom.account_id',
  clientId: 'zoom.client_id',
  clientSecret: 'zoom.client_secret',
  lastError: 'zoom.last_error',
} as const;

/** Что видит администратор. Секрет сюда не попадает никогда. */
export interface ZoomStatus {
  configured: boolean;
  accountId: string | null;
  clientId: string | null;
  lastError: string | null;
}

/**
 * Ключи служебного приложения Zoom в `app_setting`. Секрет — только в шифре
 * `CredentialCipher` (ключ `INSTAGRAM_CRED_KEY`, как у токена Instagram).
 * `SettingsService` не умеет удалять, поэтому «нет значения» — `''`.
 */
@Injectable()
export class ZoomCredentialsService {
  constructor(
    private readonly settings: SettingsService,
    private readonly cipher: CredentialCipher,
    private readonly client: ZoomClient,
  ) {}

  getStatus(): ZoomStatus {
    return {
      configured: this.read(KEYS.clientSecret) !== null,
      accountId: this.read(KEYS.accountId),
      clientId: this.read(KEYS.clientId),
      lastError: this.read(KEYS.lastError),
    };
  }

  /** Сохраняет ключи, проверив их у Zoom: неверные — ошибка ввода (400). */
  async save(input: ZoomCredentials): Promise<ZoomStatus> {
    let encrypted: string;
    try {
      encrypted = this.cipher.encrypt(input.clientSecret);
    } catch (error) {
      throw new ServiceUnavailableException(
        error instanceof Error ? error.message : String(error),
      );
    }
    try {
      await this.client.getMe(input);
    } catch (error) {
      if (!(error instanceof ZoomApiError)) throw error;
      if (error.status >= 400 && error.status < 500) {
        throw new BadRequestException(`Zoom отклонил ключи: ${error.message}`);
      }
      throw new ServiceUnavailableException(`Zoom: ${error.message}`);
    }
    await this.settings.setMany({
      [KEYS.accountId]: input.accountId,
      [KEYS.clientId]: input.clientId,
      [KEYS.clientSecret]: encrypted,
      [KEYS.lastError]: '',
    });
    return this.getStatus();
  }

  requireCredentials(): ZoomCredentials {
    const secret = this.read(KEYS.clientSecret);
    const accountId = this.read(KEYS.accountId);
    const clientId = this.read(KEYS.clientId);
    if (secret === null || accountId === null || clientId === null) {
      throw new ZoomNotConfiguredException();
    }
    let clientSecret: string;
    try {
      clientSecret = this.cipher.decrypt(secret);
    } catch (error) {
      throw new ServiceUnavailableException(
        error instanceof Error ? error.message : String(error),
      );
    }
    return { accountId, clientId, clientSecret };
  }

  private read(key: string): string | null {
    const value = this.settings.get(key);
    return value === null || value === '' ? null : value;
  }
}
