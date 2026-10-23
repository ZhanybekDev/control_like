import { BadRequestException } from '@nestjs/common';
import {
  APP_TIME_ZONE,
  instantFromZoned,
  todayIsoInAppZone,
} from '../common/time.constants';
import { MONTH_PATTERN } from './dto/org-metrics.query';

export interface MonthRange {
  /** Местная полночь первого числа. */
  start: Date;
  /** Местная полночь первого числа следующего месяца — граница исключающая. */
  end: Date;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Границы месяца моментами времени.
 *
 * Считается по МЕСТНОЙ полуночи, а не по UTC: Бишкек это UTC+6, и задача,
 * созданная первого числа в три часа ночи, в UTC-границах уехала бы в
 * предыдущий месяц — то есть пропала бы из отчёта, в который человек её ждёт.
 *
 * Смещение берётся у самой зоны через общий `instantFromZoned`, а не
 * прибавлением шести часов: константу зоны однажды поменяют, и наивная формула
 * промолчит об этом.
 */
export function monthRange(month: string): MonthRange {
  if (!MONTH_PATTERN.test(month)) {
    throw new BadRequestException(
      'Месяц указывается как ГГГГ-ММ, например 2026-09.',
    );
  }
  const [year, monthNumber] = month.split('-').map(Number);
  const nextMonth =
    monthNumber === 12 ? `${year + 1}-01` : `${year}-${pad(monthNumber + 1)}`;

  return {
    start: instantFromZoned(`${month}-01`, '00:00', APP_TIME_ZONE),
    end: instantFromZoned(`${nextMonth}-01`, '00:00', APP_TIME_ZONE),
  };
}

/** В текущем месяце будущая командировка ещё не является местом работы. */
export function secondmentPeriod(month?: string): {
  first: string;
  last: string;
} {
  const today = todayIsoInAppZone();
  if (month === undefined) return { first: today, last: today };
  const { end } = monthRange(month);
  const lastDay = todayIsoInAppZone(new Date(end.getTime() - 1));
  return { first: `${month}-01`, last: lastDay < today ? lastDay : today };
}
