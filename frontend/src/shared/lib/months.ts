// Названия месяцев в именительном падеже. Раньше этот список лежал копиями в
// month-grid и year-grid календаря дней рождения; здесь он один.
//
// Падежные формы («января», «январе») остаются в своих компонентах: это разные слова,
// и сводить их в одну таблицу значило бы плодить ключи вместо ясности.
export const MONTHS_NOMINATIVE = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const

/** 'ГГГГ-ММ' → «Август 2026». */
export function formatMonthValue(value: string): string {
  const [year, month] = value.split('-').map(Number)
  const name = MONTHS_NOMINATIVE[month - 1]
  return name === undefined ? value : `${name} ${year}`
}

/** Год и номер месяца (1–12) → 'ГГГГ-ММ'. */
export function toMonthValue(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}
