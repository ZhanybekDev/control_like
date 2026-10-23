import {
  isSeconded,
  relatedSubdivisions,
  type Account,
} from '@/entities/account'
import { CENTRAL_OFFICE_PSSI_NAME, pssiDisplayName } from '@/shared/lib'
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

export const DEFAULT_ACCOUNTS_FILTERS: AccountsFilters = {
  subdivision: CENTRAL_OFFICE_PSSI_NAME,
  position: ALL_POSITIONS,
  secondedTo: ALL_SUBDIVISIONS,
}

const byLabel = (a: FilterOption, b: FilterOption): number =>
  a.label.localeCompare(b.label, 'ru')

const positionKey = (account: Account): string =>
  account.position ?? NO_POSITION

const subdivisionKey = (value: string): string => pssiDisplayName(value)

const isSameSubdivision = (left: string, right: string): boolean =>
  subdivisionKey(left) === subdivisionKey(right)

export function matchesAccountFilters(
  account: Account,
  filters: AccountsFilters,
): boolean {
  if (
    filters.subdivision !== ALL_SUBDIVISIONS &&
    !relatedSubdivisions(account).some((subdivision) =>
      isSameSubdivision(subdivision, filters.subdivision),
    )
  ) {
    return false
  }
  if (
    filters.secondedTo !== ALL_SUBDIVISIONS &&
    (!isSeconded(account) ||
      !account.secondedTo ||
      !isSameSubdivision(account.secondedTo, filters.secondedTo))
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
  configuredSubdivisions: readonly string[],
  selected: string,
  // Подписи приходят снаружи: подсчёт не знает языка интерфейса, а «Все районы»
  // на кыргызском — другое слово.
  allLabel: string,
  secondedTo: string = ALL_SUBDIVISIONS,
): FilterOption[] {
  const matching = accounts.filter((account) =>
    matchesAccountFilters(account, {
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
      secondedTo,
    }),
  )
  const counts = countBy(
    matching
      .flatMap((account) => relatedSubdivisions(account))
      .map(subdivisionKey),
  )
  // Configuration is the shared source for registration, account editing and
  // this filter. Employee records provide counts, never new filter values.
  const values = new Set(configuredSubdivisions)
  values.add(CENTRAL_OFFICE_PSSI_NAME)
  if (selected !== ALL_SUBDIVISIONS) values.add(selected)

  const options = [...values]
    .map((value) => ({
      value,
      label: pssiDisplayName(value),
      count: counts.get(subdivisionKey(value)) ?? 0,
    }))
    .sort(byLabel)

  return [
    {
      value: ALL_SUBDIVISIONS,
      label: allLabel,
      count: matching.length,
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
  labels: { all: string; none: string },
  secondedTo: string = ALL_SUBDIVISIONS,
): FilterOption[] {
  const inSubdivision = accounts.filter((account) =>
    matchesAccountFilters(account, {
      subdivision,
      position: ALL_POSITIONS,
      secondedTo,
    }),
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
      label: labels.all,
      count: inSubdivision.length,
    },
    ...named,
    // «Без должности» — всегда последним: это не должность, а её отсутствие.
    ...(values.has(NO_POSITION)
      ? [
          {
            value: NO_POSITION,
            label: labels.none,
            count: counts.get(NO_POSITION) ?? 0,
          },
        ]
      : []),
  ]
}

export function buildSecondmentOptions(
  accounts: readonly Account[],
  selected: string,
  allLabel: string,
): FilterOption[] {
  const destinations = accounts.flatMap((account) =>
    isSeconded(account) && account.secondedTo ? [account.secondedTo] : [],
  )
  const counts = countBy(destinations)
  const values = new Set(counts.keys())
  if (selected !== ALL_SUBDIVISIONS) values.add(selected)
  return [
    { value: ALL_SUBDIVISIONS, label: allLabel, count: accounts.length },
    ...[...values]
      .map((value) => ({ value, label: value, count: counts.get(value) ?? 0 }))
      .sort(byLabel),
  ]
}
