import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { DEFAULT_LANGUAGE, isLanguage, type Language } from '@/shared/i18n/config'
import { useConfigOptions, useSubdivisionRegions } from './queries'
import type { ConfigOption, SubdivisionRegion } from './types'

/** Перевод названия справочника: на русском и на кыргызском. */
export interface LocalizedLabels {
  labelRu?: string | null
  labelKy?: string | null
}

/**
 * Название на языке сайта. Само значение — ключ (его хранят карточки и
 * блоки), а перевод — только для показа; нет перевода — исходное значение.
 */
export function localizedName(
  value: string,
  labels: LocalizedLabels | null | undefined,
  language: Language,
): string {
  const label = language === 'ky' ? labels?.labelKy : labels?.labelRu
  return label?.trim() || value
}

/** Подписи значений справочников на языке сайта. */
export interface NameLabels {
  language: Language
  subdivision: (value: string) => string
  position: (value: string) => string
  region: (name: string) => string
}

type Lookup = {
  subdivisions: Map<string, LocalizedLabels>
  positions: Map<string, LocalizedLabels>
  regions: Map<string, LocalizedLabels>
}

const EMPTY: readonly never[] = []
// Справочник один на всё приложение, а подписи просят сотни строк таблицы:
// словари строятся один раз на ответ сервера, а не в каждой строке.
const lookups = new WeakMap<object, WeakMap<object, Lookup>>()

function buildLookup(
  options: readonly ConfigOption[],
  regions: readonly SubdivisionRegion[],
): Lookup {
  const lookup: Lookup = {
    subdivisions: new Map(),
    positions: new Map(),
    regions: new Map(),
  }
  for (const option of options) {
    if (option.category === 'subdivision') lookup.subdivisions.set(option.value, option)
    else if (option.category === 'position') lookup.positions.set(option.value, option)
    if (option.region) lookup.regions.set(option.region.name, option.region)
  }
  for (const region of regions) lookup.regions.set(region.name, region)
  return lookup
}

function lookupFor(
  options: readonly ConfigOption[],
  regions: readonly SubdivisionRegion[],
): Lookup {
  let byRegions = lookups.get(options)
  if (!byRegions) {
    byRegions = new WeakMap()
    lookups.set(options, byRegions)
  }
  let lookup = byRegions.get(regions)
  if (!lookup) {
    lookup = buildLookup(options, regions)
    byRegions.set(regions, lookup)
  }
  return lookup
}

export function useNameLabels(): NameLabels {
  const { i18n } = useTranslation()
  const language = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE
  const { data: options } = useConfigOptions()
  const { data: regions } = useSubdivisionRegions()
  const list = Array.isArray(options) ? options : EMPTY
  const regionList = Array.isArray(regions) ? regions : EMPTY

  return useMemo(() => {
    const lookup = lookupFor(list, regionList)
    return {
      language,
      subdivision: (value) => localizedName(value, lookup.subdivisions.get(value), language),
      position: (value) => localizedName(value, lookup.positions.get(value), language),
      region: (name) => localizedName(name, lookup.regions.get(name), language),
    }
  }, [list, regionList, language])
}
