import { todayInZone } from '../common/time.constants';
import {
  EXPIRED_NOTICE_THRESHOLD,
  EXPIRING_SOON_DAYS,
  REMINDER_DAYS_BEFORE,
} from './contracts.constants';

/**
 * Состояние контракта. Не колонка: хранимый статус на следующий день после
 * пропущенного крона стал бы ложью, а даты лгать не умеют.
 */
export const CONTRACT_STATUSES = [
  'upcoming',
  'active',
  'expiring',
  'expired',
  'terminated',
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

// Ровно та часть контракта, от которой зависит состояние. Функции принимают её,
// а не сущность целиком, чтобы их можно было звать и над строкой запроса.
export interface ContractPeriod {
  startDate: string;
  endDate: string;
  terminatedOn: string | null;
}

const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Полночь даты в UTC как число.
 *
 * Разбор строго через `split`: `new Date('2026-08-17')` движок трактует как
 * UTC-полночь, и любая арифметика над локальной датой уезжает на день. Здесь UTC
 * выбран намеренно и одинаково для обеих дат, поэтому разность точна.
 */
function utcMillisOf(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/**
 * Сегодняшняя дата в зоне приложения как ISO `YYYY-MM-DD`.
 *
 * `todayInZone` отдаёт `CalendarDate`, а даты контракта — строки; без этой
 * обёртки преобразование расползлось бы по модулю. `new Date().toISOString()`
 * здесь запрещён: это UTC, и первые шесть часов бишкекских суток он отдаёт
 * вчерашний день — «остался 1 день» уехал бы на сутки.
 */
export function todayIsoInZone(now: Date, timeZone: string): string {
  const { year, month, day } = todayInZone(now, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Целых дней от одной даты до другой; отрицательное — если вторая в прошлом. */
export function daysBetween(fromIso: string, toIso: string): number {
  return (utcMillisOf(toIso) - utcMillisOf(fromIso)) / MILLIS_PER_DAY;
}

/**
 * Дата, которой контракт фактически заканчивается: расторжение раньше срока
 * освобождает остаток периода, и следующий контракт может начаться сразу.
 */
export function effectiveEndOf(contract: ContractPeriod): string {
  return contract.terminatedOn ?? contract.endDate;
}

/** Сколько дней осталось. 0 — срок кончается сегодня, отрицательное — уже кончился. */
export function daysLeftOf(contract: ContractPeriod, todayIso: string): number {
  return daysBetween(todayIso, effectiveEndOf(contract));
}

export function contractStatusOf(
  contract: ContractPeriod,
  todayIso: string,
): ContractStatus {
  if (contract.terminatedOn !== null) return 'terminated';
  if (contract.startDate > todayIso) return 'upcoming';

  const daysLeft = daysLeftOf(contract, todayIso);
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= EXPIRING_SOON_DAYS) return 'expiring';
  return 'active';
}

/**
 * Пересекаются ли два периода. Сравнение строк — не хитрость: ISO `YYYY-MM-DD`
 * лексикографически совпадает с хронологическим порядком.
 */
export function rangesOverlap(
  first: { start: string; end: string },
  second: { start: string; end: string },
): boolean {
  return first.start <= second.end && second.start <= first.end;
}

/**
 * Какой порог напоминания отвечает текущему остатку дней.
 *
 * Берётся **самый тесный из уже достигнутых**, а не совпадение день-в-день:
 * простоявший сутки контейнер (деплой, перезагрузка, сбой БД) иначе съел бы
 * порог целиком, а пропустить «за 1 день» нельзя — ради него всё и делается.
 *
 * Истёкший срок разбирается отдельной веткой: `min{T : T >= -1}` дал бы ноль, и
 * человек с просроченным контрактом получил бы «сегодня последний день».
 *
 * `null` — напоминать ещё рано (остаток больше самого дальнего порога).
 *
 * Набор порогов приходит аргументом: у сотрудника он свой, у кадровика свой, а
 * правило «самый тесный из достигнутых» и догон пропущенного дня — общие.
 */
export function thresholdFor(
  daysLeft: number,
  thresholds: readonly number[] = REMINDER_DAYS_BEFORE,
): number | null {
  if (daysLeft < 0) return EXPIRED_NOTICE_THRESHOLD;

  const reached = thresholds.filter((threshold) => threshold >= daysLeft);
  return reached.length === 0 ? null : Math.min(...reached);
}

/**
 * Нужно ли отправлять напоминание при этом пороге.
 *
 * Пороги идут только на убывание: уже отправленный «за 7 дней» не повторяется,
 * а «за 3 дня» проходит. Сброс `lastNotifiedDaysLeft` при переносе срока — на
 * стороне сервиса (см. ContractsService.update).
 */
export function shouldNotify(
  threshold: number | null,
  lastNotifiedDaysLeft: number | null,
): threshold is number {
  if (threshold === null) return false;
  return lastNotifiedDaysLeft === null || threshold < lastNotifiedDaysLeft;
}
