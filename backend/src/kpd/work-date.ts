import { APP_TIME_ZONE, todayInZone } from '../common/time.constants';

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Календарный день смены в зоне приложения, `YYYY-MM-DD`.
 *
 * `new Date().toISOString()` здесь запрещён: это UTC, и первые шесть часов
 * бишкекских суток он отдаёт вчерашний день — смена, открытая в 03:00, попала
 * бы во вчера и заняла бы уже израсходованный день.
 *
 * Похожий форматтер есть в `contracts/contract-status.ts`; свести их в
 * `common/time.constants.ts` — отдельная задача, здесь она бы расширила правку
 * на чужой модуль.
 */
export function workDateOf(now: Date): string {
  const { year, month, day } = todayInZone(now, APP_TIME_ZONE);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * Суббота или воскресенье в календаре — по дню вида `YYYY-MM-DD`.
 *
 * Дата разбирается как UTC-полночь намеренно: в строке уже местный календарный
 * день, и повторный перевод зон сдвинул бы его на сутки.
 *
 * Праздники и перенесённые рабочие субботы сюда не входят: календаря исключений
 * в системе нет, и делать вид, что 31 августа выходной, эта функция не должна.
 */
export function isWeekendDay(day: string): boolean {
  const [year, month, date] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  return weekday === 0 || weekday === 6;
}
