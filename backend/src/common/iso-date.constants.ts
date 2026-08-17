// Календарная дата в ISO-форме "YYYY-MM-DD" — то, что отдаёт <input type="date">
// и что хранится строкой (`account.birthDate`, сроки контрактов). Это дата, а не
// момент: у «31 августа» нет часового пояса.

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const ISO_DATE_FORMAT_MESSAGE = 'дата должна быть в формате ГГГГ-ММ-ДД';

// Срезает окружающие пробелы. Колбэк для class-transformer @Transform.
export const normalizeIsoDate = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Существует ли такая дата на самом деле.
 *
 * Одной регулярки мало: «2026-02-31» её проходит, а `Date.UTC(2026, 1, 31)`
 * молча отдаёт 3 марта. Дата, которой нет, уехала бы в базу, и объяснить её
 * потом было бы некому — поэтому проверка идёт round-trip'ом через UTC, тем же
 * приёмом, что и разбор даты рождения из ПИНа.
 */
export function isRealIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}
