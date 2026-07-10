// Mirror of backend TELEGRAM_USERNAME_REGEX: 5–32 latin/digit/underscore.
export const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/

export function normalizeTelegramUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase()
}

export function isValidTelegramUsername(raw: string): boolean {
  return TELEGRAM_USERNAME_REGEX.test(normalizeTelegramUsername(raw))
}
