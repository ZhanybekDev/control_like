// Часовой пояс приложения и общая работа с календарной датой.
//
// Раньше это жило в `birthdays/birthday-date.util.ts`, и за APP_TIME_ZONE в модуль
// поздравлений уже ходили `fund` и (по плану) учёт рабочего дня. Общее место убирает
// зависимость «табель → дни рождения», которой не должно быть.
//
// Зеркалит APP_TIME_ZONE фронтенда (frontend/src/shared/lib/datetime.ts).
export const APP_TIME_ZONE = 'Asia/Bishkek';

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
/**
 * Время момента в зоне как 'ЧЧ:ММ'.
 *
 * `hourCycle: 'h23'` обязателен: с `hour12: false` полночь в некоторых локалях
 * форматируется как 24:00, и сравнение «позже начала дня» ломается ровно в ту минуту,
 * когда его никто не проверяет.
 */
export function timeInZone(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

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
