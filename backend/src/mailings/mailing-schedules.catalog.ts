import { MAILINGS } from '../auth/permissions';

export interface SchedulableMailing {
  /** Код рассылки из `MAILINGS`. */
  readonly mailing: string;
  readonly name: string;
  readonly hint: string;
  /** Во сколько уходит, пока администратор не задал своё, — `ЧЧ:ММ`. */
  readonly defaultTime: string;
}

/**
 * Рассылки, у которых есть время отправки.
 *
 * Здесь не все: напоминания о лайках и комментариях расписания не имеют вовсе —
 * их запускают кнопкой.
 *
 * КПД спрашивают в конце рабочего дня, а не утром: человек ещё на работе и
 * помнит день. Время правится в интерфейсе, здесь только умолчание.
 *
 * Названия берутся из каталога рассылок, чтобы не заводить второй список имён,
 * который разойдётся с первым.
 */
const TIMES: ReadonlyMap<string, string> = new Map([
  ['mail.kpd', '17:30'],
  ['mail.birthdays', '09:00'],
  ['mail.fund', '09:30'],
  ['mail.contracts', '10:00'],
]);

export const SCHEDULABLE_MAILINGS: readonly SchedulableMailing[] =
  MAILINGS.filter((mailing) => TIMES.has(mailing.code)).map((mailing) => ({
    mailing: mailing.code,
    name: mailing.name,
    hint: mailing.hint,
    defaultTime: TIMES.get(mailing.code) as string,
  }));

const BY_CODE = new Map(
  SCHEDULABLE_MAILINGS.map((mailing) => [mailing.mailing, mailing]),
);

export const schedulableMailing = (code: string): SchedulableMailing | null =>
  BY_CODE.get(code) ?? null;

/** Время суток как `ЧЧ:ММ`: 24-часовой формат с ведущим нулём. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
