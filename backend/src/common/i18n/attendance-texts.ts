import { DEFAULT_LANGUAGE, type Language } from '../language.constants';
import * as ru from '../../attendance/attendance.texts';
import * as ky from './attendance.ky';

/**
 * Тексты отметки рабочего дня на языке сотрудника.
 *
 * Русский набор остаётся исходным и лежит там же, где лежал, — в
 * `attendance/attendance.texts.ts`: на него ссылаются каталог рассылок и тесты,
 * и переносить его ради симметрии значило бы трогать полпроекта.
 *
 * Язык приходит из карточки сотрудника (`account.language`). Незнакомый язык —
 * русский: это исходный текст, а не заглушка.
 */
/**
 * Форма набора, а не его содержимое: литеральные типы русских строк сделали бы
 * кыргызский набор «несовместимым» с самим собой.
 */
export interface AttendanceTexts {
  readonly NOT_LINKED: string;
  readonly NOT_AN_EMPLOYEE: string;
  readonly DEACTIVATED: string;
  readonly SIGNATURE_REJECTED: string;
  readonly PHOTO_REJECTED: string;
  readonly STORAGE_UNAVAILABLE: string;
  readonly NO_OPEN_SHIFT: string;
  readonly NO_SHIFT_THAT_DAY: string;
  readonly DAY_NOT_FINISHED: string;
  readonly DAY_ALREADY_MARKED: string;
  readonly unfinishedShift: (isoDate: string) => string;
  readonly reportSaved: string;
  readonly reportTooShort: (minLength: number) => string;
  readonly checkinDone: (time: string) => string;
  readonly alreadyOpen: (time: string) => string;
  readonly checkoutDone: (time: string) => string;
  readonly BOT_MENU_BUTTON: string;
  readonly BOT_DAY_PROMPT: string;
  readonly BOT_MORNING_FOLLOWUP: string;
  readonly BOT_REPORT_SAVED: string;
  readonly BOT_REMINDER_CHECKIN: string;
  readonly BOT_REMINDER_CHECKOUT: string;
}

const CATALOGS: Record<Language, AttendanceTexts> = { ru, ky };

export function attendanceTexts(
  language: string | null | undefined,
): AttendanceTexts {
  return (
    CATALOGS[(language as Language) ?? DEFAULT_LANGUAGE] ??
    CATALOGS[DEFAULT_LANGUAGE]
  );
}
