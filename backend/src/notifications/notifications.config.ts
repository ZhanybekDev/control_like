import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { positiveIntEnv } from '../common/env';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const VAPID_VARIABLES = [
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
] as const;

/**
 * Доставка уведомлений вне сайта.
 *
 * Web Push включается тройкой `VAPID_*`: без неё браузеры не примут
 * подписку, и кнопки «Уведомления в браузере» нет. Задана только часть
 * тройки — это опечатка в окружении, и запуск падает, а не молча
 * выключает пуши.
 */
@Injectable()
export class NotificationsConfig {
  readonly telegramConfigured: boolean;
  /** Сколько ждать перед Telegram-дайджестом непрочитанного. */
  readonly telegramDigestDelayMs: number;
  readonly vapid: VapidKeys | null;

  constructor(config: ConfigService) {
    this.telegramConfigured = Boolean(config.get<string>('TELEGRAM_BOT_TOKEN'));
    this.telegramDigestDelayMs =
      positiveIntEnv(config, 'CHAT_TG_DIGEST_DELAY_MIN') * 60_000;

    const [publicKey, privateKey, subject] = VAPID_VARIABLES.map(
      (key) => config.get<string>(key) ?? '',
    );
    const present = VAPID_VARIABLES.filter(
      (_, index) => [publicKey, privateKey, subject][index] !== '',
    );
    if (present.length === 0) {
      this.vapid = null;
    } else if (present.length < VAPID_VARIABLES.length) {
      throw new Error(
        `Web Push: заданы ${present.join(', ')}, а нужны все три — ${VAPID_VARIABLES.join(', ')}`,
      );
    } else if (!/^(mailto:|https:\/\/)/.test(subject)) {
      throw new Error(
        `VAPID_SUBJECT="${subject}" — нужен mailto:… или https://…`,
      );
    } else {
      this.vapid = { publicKey, privateKey, subject };
    }
  }
}
