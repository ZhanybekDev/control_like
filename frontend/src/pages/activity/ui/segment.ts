import { relatedSubdivisionsOf } from '@/entities/account'
import type { ActivityRow, SubdivisionInfo } from '../api/activity-api'

/**
 * Состояние сотрудника по КПД за период.
 *
 * КПД можно сдавать через сайт без Telegram, поэтому учитываем только отчёты.
 */
export type Status = 'writes' | 'silent'

export const STATUS_LABEL_KEYS: Record<Status, string> = {
  writes: 'activity.summary.writes',
  silent: 'activity.summary.silent',
}

export function statusOf(row: ActivityRow): Status {
  return row.reports > 0 ? 'writes' : 'silent'
}

export interface Filters {
  status: Status | 'all'
  pssi: string | 'all'
  search: string
  secondedTo?: string
}

export function homeSubdivisionOf(row: SubdivisionInfo): string {
  return row.homePssiName ?? row.pssiName
}

export function matchesSubdivision(
  row: SubdivisionInfo,
  pssi: string,
  secondedTo: string = 'all',
): boolean {
  return (
    (pssi === 'all' ||
      relatedSubdivisionsOf(
        homeSubdivisionOf(row),
        row.secondedTo ?? null,
      ).includes(pssi)) &&
    (secondedTo === 'all' || row.secondedTo === secondedTo)
  )
}

export function applyFilters(
  rows: ActivityRow[],
  filters: Filters,
): ActivityRow[] {
  const needle = filters.search.trim().toLowerCase()

  return rows.filter((row) => {
    if (filters.status !== 'all' && statusOf(row) !== filters.status)
      return false
    if (!matchesSubdivision(row, filters.pssi, filters.secondedTo)) return false
    if (needle !== '' && !row.fullName.toLowerCase().includes(needle))
      return false
    return true
  })
}

export function countByStatus(rows: ActivityRow[]): Record<Status, number> {
  const counts: Record<Status, number> = { writes: 0, silent: 0 }
  for (const row of rows) counts[statusOf(row)] += 1
  return counts
}

/** Список ПССИ из самих данных: справочник дублировать незачем, он разойдётся. */
export function pssiOptions(rows: readonly SubdivisionInfo[]): string[] {
  return [
    ...new Set(
      rows.flatMap((row) =>
        relatedSubdivisionsOf(homeSubdivisionOf(row), row.secondedTo ?? null),
      ),
    ),
  ].sort((left, right) => left.localeCompare(right, 'ru'))
}
