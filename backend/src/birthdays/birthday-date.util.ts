// Рассылка идёт по бишкекскому дню, а не по UTC: иначе поздравление за 1 число
// ушло бы 30-го вечером по местному времени. Зеркалит APP_TIME_ZONE фронтенда
// (frontend/src/shared/lib/datetime.ts).
export const APP_TIME_ZONE = 'Asia/Bishkek';

const FEBRUARY = 2;
const LEAP_DAY = 29;
const LEAP_DAY_FALLBACK = 28;

export interface CalendarDate {
  year: number;
  // Месяц человеческий: 1–12, а не 0–11 как у Date.
  month: number;
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

// Календарная дата момента в заданной зоне. 'en-CA' форматирует как YYYY-MM-DD,
// поэтому разбирается тем же split.
export function todayInZone(now: Date, timeZone: string): CalendarDate {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number);

  return { year, month, day };
}

/**
 * Приходится ли день рождения на указанную дату.
 *
 * Разбор строго через split: `new Date('1990-06-15')` трактуется движком как
 * UTC-полночь, и в зоне западнее UTC день уезжает на предыдущий.
 *
 * 29 февраля в невисокосный год отмечается 28-го — тем же правилом, что и в
 * календаре на фронтенде, иначе такой человек оставался бы без поздравления
 * три года из четырёх.
 */
export function birthdayFallsOn(
  birthDate: string,
  today: CalendarDate,
): boolean {
  const [, month, day] = birthDate.split('-').map(Number);

  if (month !== today.month) return false;
  if (day === today.day) return true;

  return (
    month === FEBRUARY &&
    day === LEAP_DAY &&
    today.day === LEAP_DAY_FALLBACK &&
    !isLeapYear(today.year)
  );
}
