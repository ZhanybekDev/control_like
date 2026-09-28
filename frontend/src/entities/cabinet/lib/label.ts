import type { TFunction } from 'i18next'

/** «Каб. 3 · Бухгалтерия» — одна подпись кабинета на весь интерфейс. */
export function cabinetLabel(
  t: TFunction,
  cabinet: { number: string; name: string },
): string {
  return t('cabinets.label', { number: cabinet.number, name: cabinet.name })
}
