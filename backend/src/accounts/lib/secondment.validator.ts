/**
 * Проверка командировки целиком, а не поля за полем.
 *
 * По отдельности каждое поле выглядит допустимым, а вместе они складываются в
 * бессмыслицу: место без даты начала («откомандирован, но неизвестно с когда»),
 * возврат раньше отъезда, командировка в собственное подразделение. Сообщение
 * называет ровно то, что не сходится, — иначе кадровик правит наугад.
 *
 * Проверка живёт не в декораторе DTO, а в сервисе и применяется к итоговому
 * состоянию карточки. Причина в частичном `PATCH`: запрос вправе прислать одну
 * дату возврата, не повторяя ни места, ни даты отъезда, и судить о нём можно
 * только вместе с тем, что уже лежит в базе.
 */
export interface SecondmentShape {
  pssiName: string;
  secondedTo: string | null;
  secondedFrom: string | null;
  secondedUntil: string | null;
}

export const SECONDMENT_NEEDS_START =
  'Укажите дату начала командировки вместе с местом.';
export const SECONDMENT_NEEDS_PLACE =
  'Укажите место командировки вместе с датами.';
export const SECONDMENT_ENDS_BEFORE_START =
  'Дата возвращения раньше даты отъезда.';
export const SECONDMENT_SAME_PLACE =
  'Место командировки совпадает с основным подразделением.';

/**
 * Что именно не сходится в командировке; `null` — всё в порядке.
 *
 * `undefined` читается как «пусто» наравне с `null`: карточка приезжает и из
 * базы, где колонки строго `null`, и из кода, где поле может быть не задано
 * вовсе, — и различать их значило бы пропускать невалидное состояние в
 * половине случаев.
 */
export function secondmentProblem(account: SecondmentShape): string | null {
  const place = account.secondedTo ?? null;
  const from = account.secondedFrom ?? null;
  const until = account.secondedUntil ?? null;

  if (place === null) {
    // Даты без места ничего не описывают: возвращать некого и неоткуда.
    return from === null && until === null ? null : SECONDMENT_NEEDS_PLACE;
  }
  if (from === null) return SECONDMENT_NEEDS_START;
  if (until !== null && until < from) return SECONDMENT_ENDS_BEFORE_START;
  if (place === account.pssiName) return SECONDMENT_SAME_PLACE;
  return null;
}
