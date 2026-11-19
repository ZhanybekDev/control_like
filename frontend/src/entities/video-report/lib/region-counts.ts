import type { VideoReportView } from '../model/types'

/**
 * Выезды по областям: область — поле `region` выезда, то есть то, что выбрал
 * судисполнитель из справочника, а не попадание GPS в границы. Так же
 * фильтруют ПССИ и сводка КПД. Порядок — как области встретились в выездах.
 */
export function countByRegion(items: readonly Pick<VideoReportView, 'region'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) counts.set(item.region, (counts.get(item.region) ?? 0) + 1)
  return counts
}
