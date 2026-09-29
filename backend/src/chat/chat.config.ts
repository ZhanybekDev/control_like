import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { positiveIntEnv } from '../common/env';
import type { TelegramButton } from '../telegram/telegram-sender';

const BYTES_IN_MB = 1024 * 1024;

// S3 не принимает части мельче 5 МБ (кроме последней) и больше 5 ГБ.
const S3_MIN_PART_MB = 5;

/**
 * Пределы чата — из окружения, без значений по умолчанию в коде: лимит файла
 * и размер части — решения эксплуатации (Cloudflare режет тело запроса на
 * ~100 МБ, nginx — по `client_max_body_size`), и молча подставленная цифра
 * здесь разошлась бы с ними.
 */
@Injectable()
export class ChatConfig {
  readonly maxFileBytes: number;
  readonly partBytes: number;
  /** Публичный HTTPS-адрес Mini App чата; null — кнопок `web_app` нет. */
  readonly miniAppUrl: string | null;
  /**
   * Адрес сайта для кнопки «Открыть» под сообщением в Telegram. Telegram
   * принимает в кнопке только публичный адрес, поэтому для не-https
   * `FRONTEND_ORIGIN` (локальный стенд) — null, и сообщение уходит без кнопки.
   */
  readonly siteUrl: string | null;

  constructor(config: ConfigService) {
    this.maxFileBytes =
      positiveIntEnv(config, 'CHAT_MAX_FILE_MB') * BYTES_IN_MB;
    const partMb = positiveIntEnv(config, 'CHAT_UPLOAD_PART_MB');
    if (partMb < S3_MIN_PART_MB) {
      throw new Error(
        `CHAT_UPLOAD_PART_MB=${partMb}: S3 не принимает части меньше ${S3_MIN_PART_MB} МБ`,
      );
    }
    this.partBytes = partMb * BYTES_IN_MB;
    const url = config.get<string>('CHAT_MINIAPP_URL');
    this.miniAppUrl = url === undefined || url === '' ? null : url;
    const origin = config.getOrThrow<string>('FRONTEND_ORIGIN');
    this.siteUrl = origin.startsWith('https://')
      ? origin.replace(/\/+$/, '')
      : null;
  }

  /**
   * Кнопка «Открыть» под сообщением бота. Тред открывается в Mini App чата —
   * сразу нужный, не выходя из Telegram. Если Mini App не настроен или
   * открыть нужно не тред, открывается страница сайта. null — открыть нечем
   * (локальный стенд: ни Mini App, ни https-сайта).
   */
  telegramButton(
    text: string,
    target: { sitePath: string; peerCabinetNumber: string | null },
  ): TelegramButton | null {
    if (this.miniAppUrl !== null && target.peerCabinetNumber !== null) {
      const url = new URL(this.miniAppUrl);
      url.searchParams.set('peer', target.peerCabinetNumber);
      return { text, webApp: url.toString() };
    }
    if (this.siteUrl !== null) {
      return { text, url: `${this.siteUrl}${target.sitePath}` };
    }
    return null;
  }
}
