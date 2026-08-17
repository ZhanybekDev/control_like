import type { ActivityRow } from '../api/activity-api'

/**
 * Состояние сотрудника по КПД за период.
 *
 * Три состояния, а не два: «не подключён» — это не «не пишет». Без привязанного Telegram
 * человек физически не может отметиться, и требовать от него отчёт бессмысленно — вопрос
 * решается подключением. Смешать их значит гонять руководителя за теми, кто не может
 * выполнить.
 */
export type Status = 'writes' | 'silent' | 'unlinked'

export const STATUS_TITLES: Record<Status, string> = {
  writes: 'Пишут КПД',
  silent: 'Не пишут',
  unlinked: 'Не подключены',
}

export function statusOf(row: ActivityRow): Status {
  if (!row.linked) return 'unlinked'
  return row.reports > 0 ? 'writes' : 'silent'
}

export interface Filters {
  status: Status | 'all'
  pssi: string | 'all'
  search: string
}

export function applyFilters(rows: ActivityRow[], filters: Filters): ActivityRow[] {
  const needle = filters.search.trim().toLowerCase()

  return rows.filter((row) => {
    if (filters.status !== 'all' && statusOf(row) !== filters.status) return false
    if (filters.pssi !== 'all' && row.pssiName !== filters.pssi) return false
    if (needle !== '' && !row.fullName.toLowerCase().includes(needle)) return false
    return true
  })
}

export function countByStatus(rows: ActivityRow[]): Record<Status, number> {
  const counts: Record<Status, number> = { writes: 0, silent: 0, unlinked: 0 }
  for (const row of rows) counts[statusOf(row)] += 1
  return counts
}

/** Список ПССИ из самих данных: справочник дублировать незачем, он разойдётся. */
export function pssiOptions(rows: ActivityRow[]): string[] {
  return [...new Set(rows.map((row) => row.pssiName))].sort((left, right) =>
    left.localeCompare(right, 'ru'),
  )
}
