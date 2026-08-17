export interface Page<T> {
  items: T[]
  /** Номер страницы после приведения к допустимому диапазону. */
  page: number
  pages: number
  /** Человеческие границы «показано N-M из T», считая с единицы. */
  from: number
  to: number
  total: number
}

export const PAGE_SIZES = [25, 50, 100] as const

/**
 * Разбить список на страницы.
 *
 * Номер страницы приводится к диапазону, а не проверяется вызывающим: смена месяца или
 * фильтра может сократить список так, что текущая страница окажется за концом, и тогда
 * таблица показала бы пустоту вместо данных.
 */
export function paginate<T>(rows: T[], page: number, pageSize: number): Page<T> {
  const total = rows.length
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, Math.trunc(page)), pages)
  const start = (current - 1) * pageSize
  const items = rows.slice(start, start + pageSize)

  return {
    items,
    page: current,
    pages,
    total,
    from: total === 0 ? 0 : start + 1,
    to: start + items.length,
  }
}
