// Kyrgyzstan personal identification number (ПИН): exactly 14 digits.
export const PIN_REGEX = /^\d{14}$/;

export const PIN_DIGITS = 14;

export const PIN_FORMAT_MESSAGE = 'pin must contain exactly 14 digits';

export const PIN_LEADING_DIGIT_MESSAGE = 'pin must start with 1 or 2';

export const PIN_BIRTH_DATE_MESSAGE =
  'pin digits 2-9 must be a real date of birth in the form DDMMYYYY';

// Strips whitespace so "1234 5678 9012 34" is accepted and stored as digits.
// Used as a class-transformer @Transform callback.
export const normalizePin = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replace(/\s/g, '') : value;

// A ПИН is structured, not opaque: the first digit is 1 or 2, digits 2-9 are the
// date of birth written as DDMMYYYY, and the rest is a serial number. So
// "20910200300383" carries 09.10.2003 — which is why registration asks for the
// ПИН alone and derives the date of birth from it instead of asking twice.
const PIN_LEADING_DIGITS = ['1', '2'];
const EARLIEST_BIRTH_YEAR = 1900;

export type PinProblem = 'format' | 'leading-digit' | 'birth-date';

export type PinParseResult =
  | { ok: true; birthDate: string }
  | { ok: false; problem: PinProblem };

export function pinProblemMessage(problem: PinProblem): string {
  if (problem === 'leading-digit') return PIN_LEADING_DIGIT_MESSAGE;
  if (problem === 'birth-date') return PIN_BIRTH_DATE_MESSAGE;
  return PIN_FORMAT_MESSAGE;
}

/**
 * Splits a ПИН into its meaning: either the ISO date of birth it encodes, or the
 * part of it that is wrong. `today` is an argument so the "not born in the
 * future" check is testable without faking the clock.
 */
export function parsePin(
  value: string,
  today: Date = new Date(),
): PinParseResult {
  const digits = value.replace(/\s/g, '');
  if (!PIN_REGEX.test(digits)) return { ok: false, problem: 'format' };
  if (!PIN_LEADING_DIGITS.includes(digits[0]))
    return { ok: false, problem: 'leading-digit' };

  const dayPart = digits.slice(1, 3);
  const monthPart = digits.slice(3, 5);
  const yearPart = digits.slice(5, 9);
  const [day, month, year] = [dayPart, monthPart, yearPart].map(Number);

  // Round-tripping through Date is what rejects 31.02 and a 29th of February in
  // a common year — a regex cannot know how long a month is.
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  if (
    !isRealDate ||
    year < EARLIEST_BIRTH_YEAR ||
    date.getTime() > today.getTime()
  )
    return { ok: false, problem: 'birth-date' };

  return { ok: true, birthDate: `${yearPart}-${monthPart}-${dayPart}` };
}

/** The ISO date of birth a ПИН encodes, or null when the ПИН is not valid. */
export function birthDateFromPin(
  value: string,
  today: Date = new Date(),
): string | null {
  const parsed = parsePin(value, today);
  return parsed.ok ? parsed.birthDate : null;
}

/**
 * Настоящий ли это ПИН.
 *
 * Сотрудникам, заведённым до появления ПИНа, назначен временный: четырнадцать
 * цифр, где первые две — нули, а дальше номер телефона. Настоящий ПИН
 * начинается с 1 или 2 (`PIN_LEADING_DIGITS`), поэтому ведущий ноль сам по себе
 * и означает «временный» — отдельной колонки-флага не нужно, и рассинхронизации
 * флага со значением быть не может.
 *
 * Здесь же, а не в двух местах по месту применения: правило одно, и разъехаться
 * оно не должно.
 */
export function isGenuinePin(pin: string | null): boolean {
  return pin !== null && parsePin(pin).ok;
}
