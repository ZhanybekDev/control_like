/**
 * Откомандирование: где сотрудник числится и где он работает.
 *
 * `pssiName` — родное подразделение, оно не меняется на время командировки:
 * из него человек уехал и в него вернётся. `secondedTo` со сроками — место, где
 * он работает сейчас, и именно оно решает, по какому графику считать опоздание,
 * в чью ленту КПД он попадёт и кому уйдёт напоминание.
 *
 * Возврат происходит сам, по дате: ночного сценария, «возвращающего» людей,
 * здесь нет намеренно — упавший сценарий оставил бы половину организации в
 * чужом районе, и заметили бы это не сразу.
 */

/** Поля карточки, которых достаточно, чтобы решить, где сотрудник работает. */
export interface SecondmentFields {
  pssiName: string;
  secondedTo: string | null;
  secondedFrom: string | null;
  secondedUntil: string | null;
}

/**
 * Действует ли командировка на эту дату.
 *
 * Дата приходит аргументом, а не берётся внутри: у смены она своя (`workDate`),
 * и перевод, оформленный днём, не должен задним числом менять график смены,
 * которая уже идёт.
 *
 * Открытая командировка (без `secondedUntil`) действует бессрочно — так её и
 * оформляют, когда срок возврата ещё не назван.
 */
export function isSeconded(account: SecondmentFields, onDate: string): boolean {
  // `undefined` читается как «пусто» наравне с `null`: карточка приезжает и из
  // базы, и из кода, где поле может быть не задано вовсе.
  const place = account.secondedTo ?? null;
  const from = account.secondedFrom ?? null;
  const until = account.secondedUntil ?? null;

  if (place === null || from === null) return false;
  if (onDate < from) return false;
  return until === null || onDate <= until;
}

/** Подразделение, в котором сотрудник фактически работает в этот день. */
export function effectiveSubdivision(
  account: SecondmentFields,
  onDate: string,
): string {
  const place = account.secondedTo ?? null;
  return isSeconded(account, onDate) && place !== null
    ? place
    : account.pssiName;
}

/**
 * Оба подразделения сотрудника — родное и принимающее.
 *
 * Нужно там, где человек не «либо там, либо тут»: дни рождения и календарь
 * показывают откомандированного обеим сторонам, чтобы он не выпал из родного
 * коллектива на полгода.
 */
export function relatedSubdivisions(
  account: SecondmentFields,
  onDate: string,
): string[] {
  const effective = effectiveSubdivision(account, onDate);
  return effective === account.pssiName
    ? [account.pssiName]
    : [account.pssiName, effective];
}

/** Работают ли двое в одном подразделении — родном или принимающем. */
export function sharesSubdivision(
  one: SecondmentFields,
  other: SecondmentFields,
  onDate: string,
): boolean {
  const theirs = new Set(relatedSubdivisions(other, onDate));
  return relatedSubdivisions(one, onDate).some((name) => theirs.has(name));
}
