import { MONTHS_NOMINATIVE } from './months'

export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

const DAYS_IN_WEEK = 7

/** 'ГГГГ-ММ-ДД' → «17.08.2026». Непонятное значение отдаётся как есть. */
export function toDisplayDate(value: string): string {
  const [year, month, day] = value.split('-')
  return year === undefined || day === undefined ? value : `${day}.${month}.${year}`
}

/** Год, месяц (1–12), день → 'ГГГГ-ММ-ДД'. */
export function toDateValue(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`
}

export function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function daysInMonth(year: number, month: number): number {
  // Нулевой день следующего месяца — последний день текущего, поэтому февраль и
  // високосные годы считать отдельно не нужно.
  return new Date(year, month, 0).getDate()
}

/**
 * Сколько пустых клеток перед первым числом при неделе с понедельника.
 *
 * `getDay()` считает с воскресенья, поэтому сдвигаем: иначе весь месяц уезжает на день.
 */
export function leadingBlanks(year: number, month: number): number {
  return (new Date(year, month - 1, 1).getDay() + 6) % DAYS_IN_WEEK
}

export function monthTitle(year: number, month: number): string {
  return `${MONTHS_NOMINATIVE[month - 1] ?? month} ${year}`
}

/** Сегодняшняя дата как 'ГГГГ-ММ-ДД' в местном времени, а не в UTC. */
export function todayValue(now = new Date()): string {
  return toDateValue(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

/** Текущее время как 'ЧЧ:ММ'. */
export function nowTimeValue(now = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/**
 * Ввод даты с клавиатуры: цифры превращаются в «дд.мм.гггг» по мере набора.
 *
 * Нужно потому, что дату рождения быстрее напечатать, чем листать календарь на тридцать
 * лет назад. Точки расставляются сами — человек набирает только цифры.
 */
export function formatDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(
    (part) => part !== '',
  )
  return parts.join('.')
}

/**
 * «17.08.2026» → 'ГГГГ-ММ-ДД'. `null`, если дата неполная или несуществующая.
 *
 * Проверяется именно существование: 31.02 отсеивается, иначе в базу уехала бы дата,
 * которой нет, и её потом никто не объяснит.
 */
export function parseDateInput(display: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(display)
  if (match === null) return null

  const [, day, month, year] = match.map(Number)
  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null

  return toDateValue(year, month, day)
}
