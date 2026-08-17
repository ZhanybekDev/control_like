// Рассылка идёт по бишкекскому дню, а не по UTC: иначе поздравление за 1 число
// ушло бы 30-го вечером по местному времени.
//
// APP_TIME_ZONE и работа с календарной датой переехали в `common/time.constants.ts`:
// за ними ходят и `fund`, и учёт рабочего дня, а через модуль поздравлений это
// делать неправильно. Реэкспорт оставлен, чтобы существующие импорты не менялись —
// определение при этом одно.
export {
  APP_TIME_ZONE,
  isLeapYear,
  todayInZone,
  type CalendarDate,
} from '../common/time.constants';

import { isLeapYear, type CalendarDate } from '../common/time.constants';

const FEBRUARY = 2;
const LEAP_DAY = 29;
const LEAP_DAY_FALLBACK = 28;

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
