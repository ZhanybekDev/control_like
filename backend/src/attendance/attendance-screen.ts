import type { AttendanceTexts } from '../common/i18n/attendance-texts';
import type { CheckinOutcome, ReportOutcome } from './attendance.service';
import type { Shift } from './entities/shift.entity';

/**
 * Что показать сотруднику. Один перечень на оба входа — Telegram и веб: два
 * набора состояний разъехались бы, и человек видел бы на сайте «день отмечен»,
 * пока бот просит у него КПД.
 */
export type AttendanceScreen = 'checkin' | 'open' | 'awaiting_report' | 'done';

export interface DayState {
  screen: AttendanceScreen;
  shift: Shift | null;
}

const SCREEN_BY_OUTCOME: Record<CheckinOutcome['kind'], AttendanceScreen> = {
  opened: 'open',
  'already-open': 'open',
  'unfinished-earlier': 'open',
  'day-marked': 'done',
};

export const screenOf = (outcome: CheckinOutcome): AttendanceScreen =>
  SCREEN_BY_OUTCOME[outcome.kind];

/**
 * Текст к исходу отметки.
 *
 * Двойной тап и вчерашняя незакрытая смена оба ведут на экран «смена идёт», но
 * говорят разное: во втором случае сотрудник не помнит эту смену, и сообщение
 * обязано назвать её дату — иначе «смена уже открыта» звучит как ошибка
 * приложения.
 */
export function messageOf(
  outcome: CheckinOutcome,
  formatTime: (moment: Date) => string,
  // Набор текстов приходит аргументом: он зависит от языка сотрудника, а функция
  // чистая и о карточке ничего не знает.
  texts: AttendanceTexts,
): string {
  switch (outcome.kind) {
    case 'opened':
      return texts.checkinDone(formatTime(outcome.shift.checkinAt));
    case 'already-open':
      return texts.alreadyOpen(formatTime(outcome.shift.checkinAt));
    case 'day-marked':
      return texts.DAY_ALREADY_MARKED;
    case 'unfinished-earlier':
      return texts.unfinishedShift(outcome.shift.workDate);
  }
}

/**
 * Экран и текст после попытки оставить КПД. Один разбор на оба входа: Telegram
 * и сайт обязаны одинаково отвечать на одно и то же действие.
 */
export function reportResult(
  outcome: ReportOutcome,
  formatTime: (moment: Date) => string,
  texts: AttendanceTexts,
): { screen: AttendanceScreen; message: string } {
  switch (outcome.kind) {
    case 'closed':
      return {
        screen: 'done',
        message: texts.checkoutDone(formatTime(outcome.shift.checkoutAt)),
      };
    case 'appended':
    case 'already-reported':
      return { screen: 'done', message: texts.reportSaved };
    case 'nothing-to-report':
      return { screen: 'checkin', message: texts.NO_OPEN_SHIFT };
  }
}
