// Mirror of backend TELEGRAM_USERNAME_REGEX: 5–32 latin/digit/underscore.
export const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/

export function normalizeTelegramUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase()
}

export function isValidTelegramUsername(raw: string): boolean {
  return TELEGRAM_USERNAME_REGEX.test(normalizeTelegramUsername(raw))
}

// Strips anything not allowed in a Telegram username (only latin letters, digits
// and underscores) and caps the length. Used to filter input as the user types,
// so a leading "@" and Cyrillic letters never land.
export function filterTelegramInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32)
}

// Direct chat URL. Reuses the normaliser, so a stored "@name" resolves the same
// way it does everywhere else in the app.
export function telegramChatUrl(
  username: string | null | undefined,
): string | null {
  const handle = normalizeTelegramUsername(username ?? '')
  return handle.length === 0 ? null : `https://t.me/${handle}`
}
