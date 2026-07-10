// Telegram usernames: 5–32 chars, latin letters, digits and underscores.
export const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/;

export const TELEGRAM_FORMAT_MESSAGE =
  'Некорректный Telegram-логин. Разрешены латинские буквы, цифры и подчёркивания (5–32 символа).';

// Strips leading '@'(s), trims and lowercases. Telegram logins are
// case-insensitive; we store them normalized so tags always match.
export function normalizeTelegramUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase();
}
