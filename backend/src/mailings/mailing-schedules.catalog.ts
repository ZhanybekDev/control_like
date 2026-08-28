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
 * Здесь не все восемь. Напоминания о приходе и завершении дня уходят по
 * «Графикам смен»: там время своё у каждого подразделения и завязано на флаг
 * «опоздание» — это отдельная настройка, и дублировать её здесь значило бы
 * завести два места для одного числа. Напоминания о лайках и комментариях
 * расписания не имеют вовсе: их запускают кнопкой.
 *
 * Названия берутся из каталога рассылок, чтобы не заводить второй список имён,
 * который разойдётся с первым.
 */
const TIMES: ReadonlyMap<string, string> = new Map([
  ['mail.kpd', '09:00'],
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
