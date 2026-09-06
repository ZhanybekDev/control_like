import { effectiveSubdivision, type Account } from '@/entities/account'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import {
  ALL_POSITIONS,
  ALL_SUBDIVISIONS,
  NO_POSITION,
  type AccountsFilters,
} from './types'

export interface FilterOption {
  value: string
  label: string
  /** Сколько сотрудников попадёт в список, если выбрать этот вариант. */
  count: number
}

export const NO_POSITION_LABEL = 'Без должности'
export const ALL_SUBDIVISIONS_LABEL = 'Все районы'
export const ALL_POSITIONS_LABEL = 'Все должности'

export const DEFAULT_ACCOUNTS_FILTERS: AccountsFilters = {
  subdivision: CENTRAL_OFFICE_PSSI_NAME,
  position: ALL_POSITIONS,
}

const byLabel = (a: FilterOption, b: FilterOption): number =>
  a.label.localeCompare(b.label, 'ru')

const positionKey = (account: Account): string => account.position ?? NO_POSITION

export function matchesAccountFilters(
  account: Account,
  filters: AccountsFilters,
): boolean {
  // Район фактический: кадровик, отбирая «ПССИ Нарын», ищет тех, кто работает
  // там сейчас, а не тех, за кем район числится.
  if (
    filters.subdivision !== ALL_SUBDIVISIONS &&
    effectiveSubdivision(account) !== filters.subdivision
  ) {
    return false
  }
  return (
    filters.position === ALL_POSITIONS ||
    positionKey(account) === filters.position
  )
}

function countBy(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return counts
}

/**
 * Варианты для селекта «Район»: «Все районы», затем районы по алфавиту.
 *
 * В список принудительно попадают центральный аппарат и выбранное значение,
 * даже если сотрудников там сейчас нет. Иначе выбранный район исчез бы из
 * селекта вместе с последним уволенным, и человек видел бы пустую таблицу без
 * единого намёка, по какому фильтру она пуста.
 */
export function buildSubdivisionOptions(
  accounts: readonly Account[],
  selected: string,
): FilterOption[] {
  const counts = countBy(accounts.map((account) => effectiveSubdivision(account)))
  const values = new Set(counts.keys())
  values.add(CENTRAL_OFFICE_PSSI_NAME)
  if (selected !== ALL_SUBDIVISIONS) values.add(selected)

  const options = [...values]
    .map((value) => ({ value, label: value, count: counts.get(value) ?? 0 }))
    .sort(byLabel)

  return [
    {
      value: ALL_SUBDIVISIONS,
      label: ALL_SUBDIVISIONS_LABEL,
      count: accounts.length,
    },
    ...options,
  ]
}

/**
 * Варианты для селекта «Должность»: «Все должности», затем должности по
 * алфавиту, «Без должности» — последней.
 *
 * Список строится по всем сотрудникам, а счётчик — только по выбранному району:
 * иначе выбранная должность пропадала бы при переходе в район, где её нет, и
 * продолжала бы молча резать выборку. Счётчик `0` объясняет пустую таблицу
 * честнее, чем исчезнувший пункт.
 */
export function buildPositionOptions(
  accounts: readonly Account[],
  subdivision: string,
  selected: string,
): FilterOption[] {
  const inSubdivision = accounts.filter(
    (account) =>
      subdivision === ALL_SUBDIVISIONS ||
      effectiveSubdivision(account) === subdivision,
  )
  const counts = countBy(inSubdivision.map(positionKey))

  const values = new Set(accounts.map(positionKey))
  if (selected !== ALL_POSITIONS) values.add(selected)

  const named = [...values]
    .filter((value) => value !== NO_POSITION)
    .map((value) => ({ value, label: value, count: counts.get(value) ?? 0 }))
    .sort(byLabel)

  return [
    {
      value: ALL_POSITIONS,
      label: ALL_POSITIONS_LABEL,
      count: inSubdivision.length,
    },
    ...named,
    // «Без должности» — всегда последним: это не должность, а её отсутствие.
    ...(values.has(NO_POSITION)
      ? [
          {
            value: NO_POSITION,
            label: NO_POSITION_LABEL,
            count: counts.get(NO_POSITION) ?? 0,
          },
        ]
      : []),
  ]
}
