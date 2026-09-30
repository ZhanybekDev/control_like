import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { positiveIntEnv } from '../common/env';
import { MiniAppConfig } from '../miniapp/miniapp.config';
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
  /**
   * Адрес сайта для кнопки «Открыть» под сообщением в Telegram. Telegram
   * принимает в кнопке только публичный адрес, поэтому для не-https
   * `FRONTEND_ORIGIN` (локальный стенд) — null, и сообщение уходит без кнопки.
   */
  readonly siteUrl: string | null;

  constructor(
    config: ConfigService,
    private readonly miniApp: MiniAppConfig,
  ) {
    this.maxFileBytes =
      positiveIntEnv(config, 'CHAT_MAX_FILE_MB') * BYTES_IN_MB;
    const partMb = positiveIntEnv(config, 'CHAT_UPLOAD_PART_MB');
    if (partMb < S3_MIN_PART_MB) {
      throw new Error(
        `CHAT_UPLOAD_PART_MB=${partMb}: S3 не принимает части меньше ${S3_MIN_PART_MB} МБ`,
      );
    }
    this.partBytes = partMb * BYTES_IN_MB;
    const origin = config.getOrThrow<string>('FRONTEND_ORIGIN');
    this.siteUrl = origin.startsWith('https://')
      ? origin.replace(/\/+$/, '')
      : null;
  }

  /**
   * Кнопка «Открыть» под сообщением бота. Тред и задача открываются в Mini App —
   * сразу на нужном экране, не выходя из Telegram. Если Mini App не настроен
   * или такого экрана в нём нет, открывается страница сайта. null — открыть
   * нечем (локальный стенд: ни Mini App, ни https-сайта).
   */
  telegramButton(text: string, sitePath: string): TelegramButton | null {
    const webApp = this.miniApp.link(sitePath);
    if (webApp !== null) return { text, webApp };
    if (this.siteUrl !== null) {
      return { text, url: `${this.siteUrl}${sitePath}` };
    }
    return null;
  }
}
