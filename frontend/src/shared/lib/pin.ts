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
