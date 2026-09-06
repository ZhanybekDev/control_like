/**
 * Названия месяцев берутся из `Intl`, а не из списка в коде: у второго языка
 * они свои, а держать две таблицы по двенадцать строк — это две таблицы, которые
 * разъедутся. Локаль приходит аргументом, потому что функции зовут и вне React.
 */
export function monthNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { month: 'long' })
  return Array.from({ length: 12 }, (_, index) =>
    capitalize(format.format(new Date(2000, index, 1))),
  )
}

/** Названия дней недели, с понедельника — как их рисует календарь. */
export function weekdayNamesShort(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  // 3 января 2000 года — понедельник.
  return Array.from({ length: 7 }, (_, index) =>
    capitalize(format.format(new Date(2000, 0, 3 + index))),
  )
}

// Русский `Intl` отдаёт месяц строчными («январь»), а подписи в интерфейсе —
// заголовки.
function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase() + value.slice(1)
}

/** 'ГГГГ-ММ' → «Август 2026» на языке интерфейса. */
export function formatMonthValue(value: string, locale: string): string {
  const [year, month] = value.split('-').map(Number)
  const name = monthNames(locale)[month - 1]
  return name === undefined ? value : `${name} ${year}`
}

/**
 * «8 июля» — день с месяцем на языке интерфейса.
 *
 * Форматируется дата целиком, а не склеивается из числа и названия: русскому
 * здесь нужен родительный падеж («июля», не «июль»), и получить его из списка
 * названий нельзя. Кыргызский по той же причине пишет «8-июль».
 */
export function formatDayMonth(
  day: number,
  month: number,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
  }).format(new Date(2000, month - 1, day))
}

/** Год и номер месяца (1–12) → 'ГГГГ-ММ'. */
export function toMonthValue(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}
