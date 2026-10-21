import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Api, InputFile } from 'grammy';
import {
  type TelegramPhotoRecipient,
  type TelegramReminderRecipient,
  type TelegramReminderResult,
  type TelegramSender,
} from './telegram-sender';

// Пауза между отправками — ниже лимита Telegram (~30 msg/s на разных
// получателей), чтобы не ловить 429.
const SEND_DELAY_MS = 50;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Сколько ждать по требованию Telegram, если он ответил 429.
 *
 * `retry_after` приходит в секундах и соблюдается буквально: повтор раньше
 * срока продлевает ограничение. Значение больше пяти минут означает не всплеск,
 * а меры против рассылки — тогда повтор бессмысленен и сообщение честно уходит
 * в `failed`.
 */
const MAX_RETRY_AFTER_SEC = 300;

function retryAfterOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const parameters = (error as { parameters?: { retry_after?: number } })
    .parameters;
  const seconds = parameters?.retry_after;
  if (typeof seconds !== 'number' || seconds <= 0) return null;
  return seconds <= MAX_RETRY_AFTER_SEC ? seconds : null;
}

// Шлёт ЛС через grammY Api (без long-polling — только исходящие вызовы, поэтому
// не конфликтует с поллящим ботом и не тянет за собой цикл модулей).
@Injectable()
export class TelegramSenderService implements TelegramSender {
  private readonly logger = new Logger(TelegramSenderService.name);
  private readonly api: Api | null;

  constructor(config: ConfigService) {
    const token = config.get<string>('TELEGRAM_BOT_TOKEN');
    this.api = token ? new Api(token) : null;
  }

  isConfigured(): boolean {
    return this.api !== null;
  }

  async sendReminders(
    recipients: TelegramReminderRecipient[],
    reportFailures = false,
  ): Promise<TelegramReminderResult> {
    const api = this.api;
    if (!api) {
      return { sent: 0, failed: 0 };
    }
    let sent = 0;
    let failed = 0;
    const failures: { chatId: string; definite: boolean }[] = [];
    for (const recipient of recipients) {
      try {
        const button = recipient.button;
        await this.send(() =>
          api.sendMessage(
            recipient.chatId,
            recipient.text,
            button
              ? {
                  reply_markup: {
                    inline_keyboard: [
                      [
                        'webApp' in button
                          ? {
                              text: button.text,
                              web_app: { url: button.webApp },
                            }
                          : { text: button.text, url: button.url },
                      ],
                    ],
                  },
                }
              : undefined,
          ),
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        failures.push({
          chatId: recipient.chatId,
          definite: definiteRejection(error),
        });
        this.logger.warn(`Failed to DM chat ${recipient.chatId}`, error);
      }
      await sleep(SEND_DELAY_MS);
    }
    return { sent, failed, ...(reportFailures ? { failures } : {}) };
  }

  /**
   * Одна попытка плюс один повтор, если Telegram сам попросил подождать.
   *
   * Без повтора 429 попадал в `failed`, и веерная рассылка отчитывалась
   * «отправлено 37 из 40» без всякой причины: администратор видел потерю и не
   * мог понять, чья она. Повтор ровно один — если и он упёрся в лимит, это уже
   * не всплеск, и молчать об этом не нужно.
   */
  private async send<T>(attempt: () => Promise<T>): Promise<T> {
    try {
      return await attempt();
    } catch (error) {
      const waitSec = retryAfterOf(error);
      if (waitSec === null) throw error;
      this.logger.warn(`Telegram попросил подождать ${waitSec} с — повторяю`);
      await sleep(waitSec * 1000);
      return attempt();
    }
  }

  async sendPhotos(
    recipients: TelegramPhotoRecipient[],
    reportFailures = false,
  ): Promise<TelegramReminderResult> {
    const api = this.api;
    if (!api) {
      return { sent: 0, failed: 0 };
    }
    let sent = 0;
    let failed = 0;
    const failures: { chatId: string; definite: boolean }[] = [];
    for (const recipient of recipients) {
      try {
        // sendPhoto принимает InputFile | string — «сырой» Buffer не подойдёт.
        await this.send(() =>
          api.sendPhoto(
            recipient.chatId,
            new InputFile(recipient.photo, recipient.filename),
            recipient.caption ? { caption: recipient.caption } : undefined,
          ),
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        failures.push({
          chatId: recipient.chatId,
          definite: definiteRejection(error),
        });
        this.logger.warn(`Failed to send photo to ${recipient.chatId}`, error);
      }
      await sleep(SEND_DELAY_MS);
    }
    return { sent, failed, ...(reportFailures ? { failures } : {}) };
  }
}

function definiteRejection(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('error_code' in error))
    return false;
  return (
    typeof error.error_code === 'number' &&
    error.error_code >= 400 &&
    error.error_code < 500
  );
}
