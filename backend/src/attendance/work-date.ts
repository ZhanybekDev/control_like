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
