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

/**
 * Обратный перевод: «19:00 такого-то числа в зоне приложения» → момент времени.
 *
 * Нужен там, где время назначает человек: администратор пишет «завтра в 19:00»,
 * имея в виду Бишкек, а не зону своего ноутбука. Отдать этот перевод браузеру
 * значило бы получить расхождение на шесть часов у того, кто уехал.
 *
 * Считается в два шага: сначала введённое читается как UTC, потом смотрим, какие
 * часы этот момент показывает в нужной зоне, и сдвигаем на разницу. Для Бишкека
 * (UTC+6 круглый год) одного шага хватило бы, но перевод часов в других зонах
 * ломал бы наивную формулу — а зона задаётся константой, которую однажды поменяют.
 */
export function instantFromZoned(
  date: string,
  time: string,
  timeZone: string,
): Date {
  const naive = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(naive)) {
    throw new RangeError(`Не дата и время: "${date}" "${time}"`);
  }
  // 31 февраля движок не отвергает, а переносит на 3 марта. Молча назначить
  // рассылку на другой день хуже, чем отказать: человек узнал бы об этом уже
  // из полученного письма.
  if (new Date(naive).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`Такой даты нет: "${date}"`);
  }
  const shown = wallClockAsUtc(new Date(naive), timeZone);
  return new Date(naive - (shown - naive));
}

// Показания настенных часов в зоне, прочитанные как если бы они были UTC.
// Разница с исходным моментом и есть смещение зоны на этот момент.
function wallClockAsUtc(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);

  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);

  return Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
}

/**
 * Сегодняшняя дата приложения строкой ISO — 'ГГГГ-ММ-ДД'.
 *
 * Ровно та форма, в которой хранятся календарные даты (`birthDate`, сроки
 * контрактов и командировок), поэтому их можно сравнивать строками. Зона —
 * приложения, а не сервера: в UTC граница суток уехала бы на шесть часов, и
 * командировка начиналась бы вечером предыдущего дня.
 */
export function todayIsoInAppZone(now = new Date()): string {
  const { year, month, day } = todayInZone(now, APP_TIME_ZONE);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}
