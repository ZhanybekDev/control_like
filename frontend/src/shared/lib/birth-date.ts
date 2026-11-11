import { todayValue } from './dates'

// Date of birth ("Дата рождения") in ISO date-only form "YYYY-MM-DD", as emitted
// by a native <input type="date">. Kept in sync with the backend BIRTH_DATE_REGEX.
export const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export function normalizeBirthDate(value: string): string {
  return value.trim()
}

export function isValidBirthDate(value: string): boolean {
  return BIRTH_DATE_REGEX.test(value.trim())
}

// Раньше 1900 года дата рождения действующего сотрудника — заведомо опечатка.
export const EARLIEST_BIRTH_DATE = '1900-01-01'

/**
 * Годится ли дата рождения: существующая ISO-дата, не раньше 1900-01-01 и не
 * позже сегодняшнего дня. Зеркало серверного `IsBirthDate` — форма гасит кнопку
 * до запроса, решение всё равно принимает сервер.
 *
 * ISO-строки одной длины сравниваются как строки: порядок «год-месяц-день»
 * совпадает с календарным.
 */
export function isAcceptableBirthDate(value: string, today: string = todayValue()): boolean {
  if (!BIRTH_DATE_REGEX.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  return isRealDate && value >= EARLIEST_BIRTH_DATE && value <= today
}

// "1990-06-15" → "15.06.1990" for display. Returns the input unchanged when it is
// not a plain ISO date (never throws on unexpected values).
export function formatBirthDate(iso: string): string {
  if (!BIRTH_DATE_REGEX.test(iso)) return iso
  const [year, month, day] = iso.split('-')
  return `${day}.${month}.${year}`
}
