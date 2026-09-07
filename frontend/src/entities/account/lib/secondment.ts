/**
 * Где сотрудник работает сегодня.
 *
 * Зеркалит `effectiveSubdivision` из `backend/src/accounts/lib/secondment.ts` —
 * как `CENTRAL_OFFICE_PSSI_NAME` зеркалит константу подразделения по умолчанию.
 * Клиент считает это только для показа и фильтров: напоминания, графики смен и
 * рассылки решает сервер, и спорить с ним здесь не о чем.
 */
import { todayValue } from '@/shared/lib'

export interface SecondmentFields {
  pssiName: string
  secondedTo?: string | null
  secondedFrom?: string | null
  secondedUntil?: string | null
}

/** Действует ли командировка в этот день. */
export function isSeconded(
  account: SecondmentFields,
  onDate: string = todayValue(),
): boolean {
  const place = account.secondedTo ?? null
  const from = account.secondedFrom ?? null
  const until = account.secondedUntil ?? null

  if (place === null || from === null) return false
  if (onDate < from) return false
  return until === null || onDate <= until
}

/** Подразделение, в котором сотрудник фактически работает в этот день. */
export function effectiveSubdivision(
  account: SecondmentFields,
  onDate: string = todayValue(),
): string {
  const place = account.secondedTo ?? null
  return isSeconded(account, onDate) && place !== null ? place : account.pssiName
}

/**
 * Оба подразделения сотрудника — родное и принимающее.
 *
 * Календарь дней рождения показывает откомандированного обеим сторонам: он не
 * должен выпасть из родного коллектива, пока работает в соседнем районе.
 */
export function relatedSubdivisions(
  account: SecondmentFields,
  onDate: string = todayValue(),
): string[] {
  return subdivisionsOf(account.pssiName, effectiveSubdivision(account, onDate))
}

/**
 * То же для справочника коллег, где место командировки уже посчитано сервером.
 *
 * У `DirectoryEntry` нет и не должно быть сроков: клиенту незачем знать, до
 * какого числа человек в отъезде, — ему нужно понять, кто кому коллега. Считать
 * по срокам, которых нет, значит всегда получать «не откомандирован», и
 * откомандированный тихо исчезает из календаря принимающего района.
 */
export function relatedSubdivisionsOf(
  pssiName: string,
  secondedTo: string | null,
): string[] {
  return subdivisionsOf(pssiName, secondedTo ?? pssiName)
}

function subdivisionsOf(home: string, effective: string): string[] {
  return effective === home ? [home] : [home, effective]
}

/**
 * Что не сходится в командировке, введённой на форме; `null` — всё в порядке.
 *
 * Зеркалит `secondmentProblem` из `backend/src/accounts/lib/secondment.validator.ts`.
 * Сервер проверит то же самое и откажет — но сказать об этом до отправки честнее,
 * чем показать отказ на кнопке «Сохранить». Обе формы, кадровика и своя,
 * спрашивают отсюда: третья копия правила разъехалась бы первой.
 */
export function secondmentProblem(
  input: {
    pssiName: string
    secondedTo: string
    secondedFrom: string
    secondedUntil: string
  },
  // Текст ошибки — на языке интерфейса. Ключи, а не готовые строки: правило
  // живёт в `entities`, а переводить умеет только вызывающий компонент.
  t: (key: string) => string,
): string | null {
  const place = input.secondedTo.trim()

  if (place === '') {
    // Даты без места ничего не описывают: возвращать некого и неоткуда.
    return input.secondedFrom === '' && input.secondedUntil === ''
      ? null
      : t('secondment.pickDistrictOrClear')
  }
  if (input.secondedFrom === '') return t('secondment.needFrom')
  if (input.secondedUntil !== '' && input.secondedUntil < input.secondedFrom) {
    return t('secondment.untilBeforeFrom')
  }
  if (place === input.pssiName.trim()) {
    return t('secondment.samePlace')
  }
  return null
}
