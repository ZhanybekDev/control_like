import {
  isSeconded,
  type Account,
} from '@/entities/account'
import { CENTRAL_OFFICE_PSSI_NAME, pssiDisplayName } from '@/shared/lib'
import type { ConfigOption, SubdivisionRegion } from '@/entities/config-option'
import {
  ALL_POSITIONS,
  ALL_REGIONS,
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
  region: ALL_REGIONS,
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

const subdivisionIdentity = (
  value: string,
  subdivisions: readonly ConfigOption[],
): string => {
  const key = subdivisionKey(value)
  const option = subdivisions.find(
    (candidate) =>
      candidate.category === 'subdivision' &&
      subdivisionKey(candidate.value) === key,
  )
  return option ? `id:${option.id}` : `name:${key}`
}

const accountSubdivisionIdentities = (
  account: Account,
  subdivisions: readonly ConfigOption[],
): string[] => {
  const identities = new Set<string>()
  identities.add(
    account.subdivisionId == null
      ? subdivisionIdentity(account.pssiName, subdivisions)
      : `id:${account.subdivisionId}`,
  )
  if (isSeconded(account) && account.secondedTo) {
    identities.add(subdivisionIdentity(account.secondedTo, subdivisions))
  }
  return [...identities]
}

export function accountRegions(
  account: Account,
  subdivisions: readonly ConfigOption[],
): SubdivisionRegion[] {
  const identities = new Set(
    accountSubdivisionIdentities(account, subdivisions),
  )
  return subdivisions.flatMap((option) =>
    option.category === 'subdivision' &&
    option.region &&
    identities.has(`id:${option.id}`)
      ? [option.region]
      : [],
  )
}

export function matchesAccountFilters(
  account: Account,
  filters: AccountsFilters,
  subdivisions: readonly ConfigOption[] = [],
): boolean {
  if (
    filters.region !== ALL_REGIONS &&
    !accountRegions(account, subdivisions).some(
      (region) => String(region.id) === filters.region,
    )
  ) {
    return false
  }
  if (
    filters.subdivision !== ALL_SUBDIVISIONS &&
    !accountSubdivisionIdentities(account, subdivisions).includes(
      subdivisionIdentity(filters.subdivision, subdivisions),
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

export function buildRegionOptions(
  accounts: readonly Account[],
  subdivisions: readonly ConfigOption[],
  allLabel: string,
  secondedTo: string = ALL_SUBDIVISIONS,
): FilterOption[] {
  const matching = accounts.filter((account) =>
    matchesAccountFilters(account, {
      ...DEFAULT_ACCOUNTS_FILTERS,
      subdivision: ALL_SUBDIVISIONS,
      secondedTo,
    }),
  )
  const counts = countBy(
    matching.flatMap((account) => [
      ...new Set(accountRegions(account, subdivisions).map((region) => String(region.id))),
    ]),
  )
  const regions = new Map(
    subdivisions.flatMap((option) =>
      option.category === 'subdivision' && option.region
        ? [[String(option.region.id), option.region] as const]
        : [],
    ),
  )
  return [
    { value: ALL_REGIONS, label: allLabel, count: matching.length },
    ...[...regions]
      .map(([value, region]) => ({ value, label: region.name, count: counts.get(value) ?? 0 }))
      .sort(byLabel),
  ]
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
  configuredSubdivisions: readonly (ConfigOption | string)[],
  selected: string,
  // Подписи приходят снаружи: подсчёт не знает языка интерфейса, а «Все районы»
  // на кыргызском — другое слово.
  allLabel: string,
  secondedTo: string = ALL_SUBDIVISIONS,
): FilterOption[] {
  const matching = accounts.filter((account) =>
    matchesAccountFilters(account, {
      region: ALL_REGIONS,
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
      secondedTo,
    }),
  )
  const configuration = configuredSubdivisions.filter(
    (item): item is ConfigOption => typeof item !== 'string',
  )
  const counts = countBy(
    matching.flatMap((account) =>
      accountSubdivisionIdentities(account, configuration),
    ),
  )
  // Configuration is the shared source for registration, account editing and
  // this filter. Employee records provide counts, never new filter values.
  const values = new Set(
    configuredSubdivisions.map((item) =>
      typeof item === 'string' ? item : item.value,
    ),
  )
  values.add(CENTRAL_OFFICE_PSSI_NAME)
  if (selected !== ALL_SUBDIVISIONS) values.add(selected)

  const options = [...values]
    .map((value) => ({
      value,
      label: pssiDisplayName(value),
      count: counts.get(subdivisionIdentity(value, configuration)) ?? 0,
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
  region: string = ALL_REGIONS,
  subdivisions: readonly ConfigOption[] = [],
): FilterOption[] {
  const inSubdivision = accounts.filter((account) =>
    matchesAccountFilters(
      account,
      { region, subdivision, position: ALL_POSITIONS, secondedTo },
      subdivisions,
    ),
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
  region: string = ALL_REGIONS,
  subdivisions: readonly ConfigOption[] = [],
): FilterOption[] {
  const matching = accounts.filter((account) =>
    matchesAccountFilters(account, {
      ...DEFAULT_ACCOUNTS_FILTERS,
      subdivision: ALL_SUBDIVISIONS,
      region,
    }, subdivisions),
  )
  const destinations = matching.flatMap((account) =>
    isSeconded(account) && account.secondedTo ? [account.secondedTo] : [],
  )
  const counts = countBy(destinations)
  const values = new Set(
    accounts.flatMap((account) =>
      isSeconded(account) && account.secondedTo ? [account.secondedTo] : [],
    ),
  )
  if (selected !== ALL_SUBDIVISIONS) values.add(selected)
  return [
    { value: ALL_SUBDIVISIONS, label: allLabel, count: matching.length },
    ...[...values]
      .map((value) => ({ value, label: value, count: counts.get(value) ?? 0 }))
      .sort(byLabel),
  ]
}
