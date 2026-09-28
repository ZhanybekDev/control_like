import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
  /** Сколько ждать, прежде чем продублировать непрочитанное в Telegram. */
  readonly telegramDigestDelayMs: number;
  /** Публичный HTTPS-адрес Mini App чата; null — кнопок `web_app` нет. */
  readonly miniAppUrl: string | null;

  constructor(config: ConfigService) {
    this.maxFileBytes = positiveInt(config, 'CHAT_MAX_FILE_MB') * BYTES_IN_MB;
    const partMb = positiveInt(config, 'CHAT_UPLOAD_PART_MB');
    if (partMb < S3_MIN_PART_MB) {
      throw new Error(
        `CHAT_UPLOAD_PART_MB=${partMb}: S3 не принимает части меньше ${S3_MIN_PART_MB} МБ`,
      );
    }
    this.partBytes = partMb * BYTES_IN_MB;
    this.telegramDigestDelayMs =
      positiveInt(config, 'CHAT_TG_DIGEST_DELAY_MIN') * 60_000;
    const url = config.get<string>('CHAT_MINIAPP_URL');
    this.miniAppUrl = url === undefined || url === '' ? null : url;
  }
}

function positiveInt(config: ConfigService, key: string): number {
  const raw = config.getOrThrow<string>(key);
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key}="${raw}" — нужно целое число больше нуля`);
  }
  return value;
}
