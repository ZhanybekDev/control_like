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

export interface TelegramSender {
  // Whether a bot token is configured (otherwise messages can't be sent).
  isConfigured(): boolean;
  // Sends each reminder sequentially (throttled) and reports the tally.
  sendReminders(
    recipients: TelegramReminderRecipient[],
  ): Promise<TelegramReminderResult>;
}

export const TELEGRAM_SENDER = Symbol('TELEGRAM_SENDER');
