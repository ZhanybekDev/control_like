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
