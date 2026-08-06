// Public contract for sending Telegram direct messages. Consumers (monitoring)
// depend on this interface, not on the grammY implementation, so they stay
// testable and there's no module cycle with the polling bot.

export interface TelegramReminderRecipient {
  // Numeric Telegram chat id (stored on the account after registration).
  chatId: string;
  // Fully built, per-recipient message text.
  text: string;
}

export interface TelegramReminderResult {
  sent: number;
  failed: number;
}

export interface TelegramPhotoRecipient {
  chatId: string;
  // Image bytes; the implementation wraps them in grammY's InputFile.
  photo: Buffer;
  // Filename Telegram shows — also decides how it renders the upload.
  filename: string;
  caption?: string;
}

export interface TelegramSender {
  // Whether a bot token is configured (otherwise messages can't be sent).
  isConfigured(): boolean;
  // Sends each reminder sequentially (throttled) and reports the tally.
  sendReminders(
    recipients: TelegramReminderRecipient[],
  ): Promise<TelegramReminderResult>;
  // Same throttling, but for image messages (e.g. a payment QR).
  sendPhotos(
    recipients: TelegramPhotoRecipient[],
  ): Promise<TelegramReminderResult>;
}

export const TELEGRAM_SENDER = Symbol('TELEGRAM_SENDER');
