import { DEFAULT_LANGUAGE, type Language } from '../language.constants';
import * as ru from '../../kpd/kpd.texts';
import * as ky from './kpd.ky';

/**
 * Тексты КПД на языке сотрудника.
 *
 * Язык приходит из карточки сотрудника (`account.language`). Незнакомый язык —
 * русский: это исходный текст, а не заглушка.
 */

/**
 * Форма набора, а не его содержимое: литеральные типы русских строк сделали бы
 * кыргызский набор «несовместимым» с самим собой.
 */
export interface KpdTexts {
  readonly NOT_AN_EMPLOYEE: string;
  readonly DEACTIVATED: string;
  readonly FUTURE_DAY: string;
  readonly NO_REPORT_THAT_DAY: string;
  readonly VIDEO_ONLY: string;
  readonly reportSaved: string;
  readonly reportTooShort: (minLength: number) => string;
  readonly BOT_MENU_BUTTON: string;
  readonly BOT_DAY_BUTTON: string;
  readonly BOT_DAY_PROMPT: string;
  readonly BOT_REMINDER_KPD: string;
  readonly BOT_REPORT_SAVED: string;
  readonly BOT_REPORT_UPDATED: string;
  readonly BOT_ALREADY_REPORTED: string;
  readonly BOT_VIDEO_ONLY: string;
}

const CATALOGS: Record<Language, KpdTexts> = { ru, ky };

export function kpdTexts(language: string | null | undefined): KpdTexts {
  return (
    CATALOGS[(language as Language) ?? DEFAULT_LANGUAGE] ??
    CATALOGS[DEFAULT_LANGUAGE]
  );
}
