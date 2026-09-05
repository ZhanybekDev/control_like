// Kyrgyzstan phone numbers in canonical form: "+996" followed by 9 digits,
// e.g. +996509311322. Kept in sync with the backend regex.
export const KG_PHONE_REGEX = /^\+996\d{9}$/

// Strips spaces, dashes and parentheses so "+996 509 311 322" becomes canonical.
export function normalizeKgPhone(value: string): string {
  return value.replace(/[\s()-]/g, '')
}

export function isValidKgPhone(value: string): boolean {
  return KG_PHONE_REGEX.test(normalizeKgPhone(value))
}

// Number of national digits after the +996 country code.
const KG_NATIONAL_DIGITS = 9

// Formats raw user input into the display form "+996 XXX XXX XXX" as they type.
// Accepts pasted values in any shape (local "0509...", "996509...", spaced or
// dashed) by reducing to digits first, then re-grouping. Returns "" for empty
// input so the field stays clearable instead of locking a "+996" prefix in.
export function formatKgPhoneInput(value: string): string {
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('996')) {
    digits = digits.slice(3)
  } else if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '')
  }
  digits = digits.slice(0, KG_NATIONAL_DIGITS)
  if (digits.length === 0) return ''

  const groups = [
    digits.slice(0, 3),
    digits.slice(3, 6),
    digits.slice(6, 9),
  ].filter(Boolean)
  return `+996 ${groups.join(' ')}`
}

/**
 * Ссылка на чат в WhatsApp по номеру.
 *
 * `wa.me` принимает только цифры — плюс и пробелы ломают ссылку. Формат
 * отображения при этом остаётся человеческим: пользователь видит
 * «+996 509 311 322», а уходит по «996509311322».
 *
 * Пустой номер даёт `null`, а не ссылку в никуда: у части перенесённых записей
 * телефона нет, и «открыть чат» без номера открыл бы пустой WhatsApp.
 */
export function whatsappChatUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  return digits.length === 0 ? null : `https://wa.me/${digits}`
}
