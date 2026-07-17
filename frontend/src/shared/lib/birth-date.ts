// Date of birth ("Дата рождения") in ISO date-only form "YYYY-MM-DD", as emitted
// by a native <input type="date">. Kept in sync with the backend BIRTH_DATE_REGEX.
export const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export function normalizeBirthDate(value: string): string {
  return value.trim()
}

export function isValidBirthDate(value: string): boolean {
  return BIRTH_DATE_REGEX.test(value.trim())
}

// "1990-06-15" → "15.06.1990" for display. Returns the input unchanged when it is
// not a plain ISO date (never throws on unexpected values).
export function formatBirthDate(iso: string): string {
  if (!BIRTH_DATE_REGEX.test(iso)) return iso
  const [year, month, day] = iso.split('-')
  return `${day}.${month}.${year}`
}
