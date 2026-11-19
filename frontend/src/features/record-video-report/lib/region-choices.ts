import type { ConfigOption, SubdivisionRegion } from '@/entities/config-option'

export interface RegionChoice {
  value: string
  label: string
}

/**
 * Области для выбора в форме выезда: справочник областей плюс все области,
 * на которые ссылаются подразделения. `/subdivision-regions` отдаёт только
 * семь областей страны, а у ПССИ Бишкека область — «Бишкек»; без объединения
 * бишкекский судисполнитель не смог бы выбрать свою область, хотя сервер
 * проверяет её по полному справочнику и примет. Без дублей — по названию:
 * оно и есть значение поля (и ключ пункта списка), в справочнике оно
 * уникально. По алфавиту на языке сайта.
 */
export function regionChoices(
  subdivisions: readonly ConfigOption[],
  regions: readonly SubdivisionRegion[],
  label: (name: string) => string,
): RegionChoice[] {
  const byName = new Map<string, SubdivisionRegion>()
  for (const region of regions) byName.set(region.name, region)
  for (const subdivision of subdivisions) {
    if (subdivision.region && !byName.has(subdivision.region.name)) {
      byName.set(subdivision.region.name, subdivision.region)
    }
  }
  return [...byName.values()]
    .map((region) => ({ value: region.name, label: label(region.name) }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
