import type { SearchableSelectOption } from '@/shared/ui/searchable-select'
import type { ConfigOption } from './types'

export function filterSubdivisions(rows: readonly ConfigOption[], query: string): ConfigOption[] {
  const needle = query.trim().toLocaleLowerCase('ru')
  if (!needle) return [...rows]
  return rows.filter((row) => `${row.value} ${row.region?.name ?? ''} ${row.postalIndex ?? ''} ${row.email ?? ''} ${row.address ?? ''} ${row.currentHead?.fullName ?? ''}`.toLocaleLowerCase('ru').includes(needle))
}

export function subdivisionOptions(rows: readonly ConfigOption[], unassigned: string): SearchableSelectOption[] {
  return rows.filter((row) => row.category === 'subdivision').map((row) => ({
    value: row.value,
    label: row.value,
    group: row.region?.name ?? unassigned,
  })).sort((a, b) => a.group.localeCompare(b.group, 'ru') || a.label.localeCompare(b.label, 'ru'))
}

export function groupSubdivisionOptions(options: SearchableSelectOption[], rows: readonly ConfigOption[], unassigned: string): SearchableSelectOption[] {
  if (!rows.some((row) => row.regionId != null)) return options
  const groups = new Map(subdivisionOptions(rows, unassigned).map((option) => [option.value, option.group]))
  return options.map((option) => ({ ...option, group: groups.get(option.value) })).sort((a, b) =>
    (a.group ?? '').localeCompare(b.group ?? '', 'ru') || a.label.localeCompare(b.label, 'ru'))
}
