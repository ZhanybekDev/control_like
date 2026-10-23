import { useCallback, useEffect, useState } from 'react'
import { loadAccountsFilters, saveAccountsFilters } from './storage'
import type { AccountsFilters } from './types'
import { ALL_SUBDIVISIONS } from './types'

export interface AccountsFiltersControls {
  filters: AccountsFilters
  setRegion: (region: string) => void
  setSubdivision: (subdivision: string) => void
  setPosition: (position: string) => void
  setSecondedTo: (secondedTo: string) => void
}

/**
 * Состояние панели фильтров страницы «Пользователи», переживающее перезаход.
 *
 * Ссылка на `filters` меняется только вместе со значением — на этом держится
 * возврат таблицы на первую страницу при смене фильтра.
 */
export function useAccountsFilters(): AccountsFiltersControls {
  const [filters, setFilters] = useState<AccountsFilters>(loadAccountsFilters)

  useEffect(() => {
    saveAccountsFilters(filters)
  }, [filters])

  const setRegion = useCallback((region: string) => {
    setFilters((prev) =>
      prev.region === region
        ? prev
        : { ...prev, region, subdivision: ALL_SUBDIVISIONS },
    )
  }, [])

  const setSubdivision = useCallback((subdivision: string) => {
    setFilters((prev) =>
      prev.subdivision === subdivision ? prev : { ...prev, subdivision },
    )
  }, [])

  const setPosition = useCallback((position: string) => {
    setFilters((prev) =>
      prev.position === position ? prev : { ...prev, position },
    )
  }, [])

  const setSecondedTo = useCallback((secondedTo: string) => {
    setFilters((prev) =>
      prev.secondedTo === secondedTo ? prev : { ...prev, secondedTo },
    )
  }, [])

  return { filters, setRegion, setSubdivision, setPosition, setSecondedTo }
}
