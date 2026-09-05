// Kyrgyzstan personal identification number (ПИН): exactly 14 digits.
// Kept in sync with the backend PIN_REGEX.
export const PIN_REGEX = /^\d{14}$/

// Strips everything but digits so "1234 5678 9012 34" becomes canonical.
export function normalizePin(value: string): string {
  return value.replace(/\D/g, '')
}

// A ПИН is valid only if it also decodes: see `parsePin` below. `PIN_REGEX`
// alone answers "does it look like a ПИН" (used to tell a ПИН from a phone
// number at login), which is a weaker question than "is this one real".
export function isValidPin(value: string): boolean {
  return parsePin(value).ok
}

// The problem with `value`, or null when it is a valid ПИН — for fields that
// want to name what is wrong instead of repeating "14 цифр" at every failure.
export function pinProblemOf(value: string): PinProblem | null {
  const parsed = parsePin(value)
  return parsed.ok ? null : parsed.problem
}

export const PIN_DIGITS = 14

// A ПИН is structured, not opaque: the first digit is 1 or 2, digits 2-9 are the
// date of birth written as DDMMYYYY, and the rest is a serial number. So
// "20910200300383" carries 09.10.2003 — which is why the registration form asks
// for the ПИН alone and derives the date of birth instead of asking twice.
// Kept in sync with the backend `parsePin`.
const PIN_LEADING_DIGITS = ['1', '2']
const EARLIEST_BIRTH_YEAR = 1900

export type PinProblem = 'format' | 'leading-digit' | 'birth-date'

export type PinParseResult =
  | { ok: true; birthDate: string }
  | { ok: false; problem: PinProblem }

const PIN_PROBLEM_MESSAGES: Record<PinProblem, string> = {
  format: 'ПИН — ровно 14 цифр.',
  'leading-digit': 'ПИН начинается с 1 или 2.',
  'birth-date': 'Цифры со 2-й по 9-ю — это дата рождения в формате ДДММГГГГ.',
}

export function pinProblemMessage(problem: PinProblem): string {
  return PIN_PROBLEM_MESSAGES[problem]
}

/**
 * Splits a ПИН into its meaning: either the ISO date of birth it encodes, or the
 * part of it that is wrong. `today` is an argument so the "not born in the
 * future" check is testable without faking the clock.
 */
export function parsePin(value: string, today: Date = new Date()): PinParseResult {
  const digits = normalizePin(value)
  if (!PIN_REGEX.test(digits)) return { ok: false, problem: 'format' }
  if (!PIN_LEADING_DIGITS.includes(digits[0]))
    return { ok: false, problem: 'leading-digit' }

  const dayPart = digits.slice(1, 3)
  const monthPart = digits.slice(3, 5)
  const yearPart = digits.slice(5, 9)
  const [day, month, year] = [dayPart, monthPart, yearPart].map(Number)

  // Round-tripping through Date is what rejects 31.02 and a 29th of February in
  // a common year — a regex cannot know how long a month is.
  const date = new Date(Date.UTC(year, month - 1, day))
  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  if (!isRealDate || year < EARLIEST_BIRTH_YEAR || date.getTime() > today.getTime())
    return { ok: false, problem: 'birth-date' }

  return { ok: true, birthDate: `${yearPart}-${monthPart}-${dayPart}` }
}

/** The ISO date of birth a ПИН encodes, or null when the ПИН is not valid. */
export function birthDateFromPin(
  value: string,
  today: Date = new Date(),
): string | null {
  const parsed = parsePin(value, today)
  return parsed.ok ? parsed.birthDate : null
}

/**
 * Разбивка ПИНа при вводе — по его смыслу, а не на равные куски.
 *
 * ПИН не однородная строка: первая цифра, день, месяц, год и порядковый номер
 * («1 01 01 1991 00123»). Прежняя группировка по четыре («1010 1199 1000 01»)
 * резала дату посередине, и сверить ПИН с паспортом глазами было нельзя — год
 * оказывался расколот между двумя группами.
 *
 * Лишние цифры обрезаются здесь, а не только проверяются при отправке: тогда
 * пятнадцатая просто не появляется, и «ПИН — это ровно 14 цифр» может означать
 * только «слишком коротко».
 */
export function formatPinInput(value: string): string {
  const digits = normalizePin(value).slice(0, PIN_DIGITS)
  const groups = [
    digits.slice(0, 1),
    digits.slice(1, 3),
    digits.slice(3, 5),
    digits.slice(5, 9),
    digits.slice(9, 14),
  ].filter(Boolean)
  return groups.join(' ')
}

/**
 * Тот же формат для показа готового ПИНа.
 *
 * Отдельная функция, потому что вход разный: сюда приходит значение из базы, и
 * обрезать его молча нельзя — если в базе оказалось не четырнадцать цифр, это
 * надо увидеть, а не спрятать за форматированием.
 */
export function formatPinForDisplay(pin: string | null | undefined): string {
  const digits = normalizePin(pin ?? '')
  if (digits.length !== PIN_DIGITS) return pin ?? ''
  return formatPinInput(digits)
}

// Where the caret belongs after a masked field has been reformatted.
//
// A controlled input whose value is rewritten on every keystroke sends the
// caret to the end, so correcting the third digit of fourteen means retyping
// the rest. The anchor that survives reformatting is not the character offset
// but the count of digits in front of the caret: keep that constant and the
// caret stays on the same digit no matter how the spaces move.
export function caretAfterDigits(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0
  let seen = 0
  for (let index = 0; index < formatted.length; index += 1) {
    if (/\d/.test(formatted[index])) {
      seen += 1
      if (seen === digitsBefore) return index + 1
    }
  }
  return formatted.length
}

/** How many digits sit before `caret` in `value`. */
export function digitsBeforeCaret(value: string, caret: number): number {
  return normalizePin(value.slice(0, caret)).length
}

/**
 * Настоящий ли это ПИН.
 *
 * Зеркало серверного `isGenuinePin`. Сотрудникам, заведённым до появления ПИНа,
 * назначен временный: четырнадцать цифр, где первые две — нули, а дальше номер
 * телефона. Настоящий начинается с 1 или 2, поэтому ведущий ноль сам означает
 * «временный» — отдельного флага не нужно, и разойтись со значением ему негде.
 */
export function isGenuinePin(value: string | null): boolean {
  return value !== null && parsePin(value).ok
}
