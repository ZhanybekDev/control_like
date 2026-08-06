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
  ): Promise<TelegramReminderResult> {
    if (!this.api) {
      return { sent: 0, failed: 0 };
    }
    let sent = 0;
    let failed = 0;
    for (const recipient of recipients) {
      try {
        await this.api.sendMessage(recipient.chatId, recipient.text);
        sent += 1;
      } catch (error) {
        failed += 1;
        this.logger.warn(`Failed to DM chat ${recipient.chatId}`, error);
      }
      await sleep(SEND_DELAY_MS);
    }
    return { sent, failed };
  }

  async sendPhotos(
    recipients: TelegramPhotoRecipient[],
  ): Promise<TelegramReminderResult> {
    if (!this.api) {
      return { sent: 0, failed: 0 };
    }
    let sent = 0;
    let failed = 0;
    for (const recipient of recipients) {
      try {
        // sendPhoto принимает InputFile | string — «сырой» Buffer не подойдёт.
        await this.api.sendPhoto(
          recipient.chatId,
          new InputFile(recipient.photo, recipient.filename),
          recipient.caption ? { caption: recipient.caption } : undefined,
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        this.logger.warn(`Failed to send photo to ${recipient.chatId}`, error);
      }
      await sleep(SEND_DELAY_MS);
    }
    return { sent, failed };
  }
}
