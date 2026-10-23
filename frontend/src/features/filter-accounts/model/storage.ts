import { DEFAULT_ACCOUNTS_FILTERS } from './filters'
import type { AccountsFilters } from './types'

const STORAGE_KEY = 'control-like:accounts-filters'

type StoredFilters = Omit<AccountsFilters, 'secondedTo' | 'region'> &
  Partial<Pick<AccountsFilters, 'secondedTo' | 'region'>>

function isFilters(value: unknown): value is StoredFilters {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<AccountsFilters>
  return (
    typeof candidate.subdivision === 'string' &&
    typeof candidate.position === 'string' &&
    (candidate.region === undefined || typeof candidate.region === 'string') &&
    (candidate.secondedTo === undefined ||
      typeof candidate.secondedTo === 'string')
  )
}

/**
 * Последний выбор человека. Район сохраняется вместе с должностью, потому что
 * возвращаются к своему району, а не к общему списку.
 *
 * Ничего не сохранено, хранилище недоступно (приватный режим) или запись битая —
 * отдаём умолчание: центральный аппарат и все должности.
 */
export function loadAccountsFilters(): AccountsFilters {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return DEFAULT_ACCOUNTS_FILTERS
  }
  if (raw === null) return DEFAULT_ACCOUNTS_FILTERS

  try {
    const parsed: unknown = JSON.parse(raw)
    return isFilters(parsed)
      ? {
          subdivision: parsed.subdivision,
          position: parsed.position,
          region: parsed.region ?? DEFAULT_ACCOUNTS_FILTERS.region,
          // Сохранённый до появления нового фильтра выбор района не теряется.
          secondedTo: parsed.secondedTo ?? DEFAULT_ACCOUNTS_FILTERS.secondedTo,
        }
      : DEFAULT_ACCOUNTS_FILTERS
  } catch {
    return DEFAULT_ACCOUNTS_FILTERS
  }
}

export function saveAccountsFilters(filters: AccountsFilters): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters))
  } catch {
    // Хранилище недоступно — фильтр работает, просто не переживёт перезаход.
  }
}
