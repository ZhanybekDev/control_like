// Kyrgyzstan personal identification number (ПИН): exactly 14 digits.
// Kept in sync with the backend PIN_REGEX.
export const PIN_REGEX = /^\d{14}$/

// Strips everything but digits so "1234 5678 9012 34" becomes canonical.
export function normalizePin(value: string): string {
  return value.replace(/\D/g, '')
}

export function isValidPin(value: string): boolean {
  return PIN_REGEX.test(normalizePin(value))
}

export const PIN_DIGITS = 14

// What a PIN field accepts as it is typed, mirroring formatKgPhoneInput: only
// digits, never more than fourteen of them, grouped the way the placeholder
// promises («1234 5678 9012 34»). Capping here rather than only validating on
// submit means a fifteenth digit simply does not appear, so «ПИН — это ровно 14
// цифр» can now only mean too short.
export function formatPinInput(value: string): string {
  const digits = normalizePin(value).slice(0, PIN_DIGITS)
  const groups = [
    digits.slice(0, 4),
    digits.slice(4, 8),
    digits.slice(8, 12),
    digits.slice(12, 14),
  ].filter(Boolean)
  return groups.join(' ')
}
