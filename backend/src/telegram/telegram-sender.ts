// Public contract for sending Telegram direct messages. Consumers (monitoring)
// depend on this interface, not on the grammY implementation, so they stay
// testable and there's no module cycle with the polling bot.

export interface TelegramReminderRecipient {
  // Numeric Telegram chat id (stored on the account after registration).
  chatId: string;
  // Fully built, per-recipient message text.
  text: string;
  // One inline button under the message: a page of the site or a Mini App.
  // Telegram accepts only public https URLs here — never localhost.
  button?: TelegramButton;
}

// `url` opens a page of the site in the browser; `webApp` opens a Mini App
// right inside Telegram (allowed only in the private chat with the bot —
// exactly where these messages go).
export type TelegramButton =
  | { text: string; url: string }
  | { text: string; webApp: string };

export interface TelegramReminderResult {
  sent: number;
  failed: number;
  failures?: { chatId: string; definite: boolean }[];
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
    reportFailures?: boolean,
  ): Promise<TelegramReminderResult>;
  // Same throttling, but for image messages (e.g. a payment QR).
  sendPhotos(
    recipients: TelegramPhotoRecipient[],
    reportFailures?: boolean,
  ): Promise<TelegramReminderResult>;
}

export const TELEGRAM_SENDER = Symbol('TELEGRAM_SENDER');
