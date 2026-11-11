import type { OrgUnit, TerritorialUnit } from '../model/types'

/**
 * Блок и все блоки под ним — их нельзя выбрать вышестоящими для него: вышел
 * бы круг. Защита от петли в данных — множество посещённых.
 */
export function descendantsOf(
  units: readonly Pick<OrgUnit, 'id' | 'parentId'>[],
  unitId: number,
): Set<number> {
  const result = new Set<number>([unitId])
  let frontier = [unitId]
  while (frontier.length > 0) {
    const next: number[] = []
    for (const unit of units) {
      if (
        unit.parentId !== null &&
        frontier.includes(unit.parentId) &&
        !result.has(unit.id)
      ) {
        result.add(unit.id)
        next.push(unit.id)
      }
    }
    frontier = next
  }
  return result
}

/**
 * Сколько людей в блоке всего — сам блок и всё под ним. У блока
 * территориальных подразделений свои люди — все люди ПССИ.
 */
export function totalsOf(
  units: readonly OrgUnit[],
  territorial: readonly TerritorialUnit[],
): Map<number, number> {
  const territorialCount = territorial.reduce((sum, unit) => sum + unit.count, 0)
  const own = new Map(
    units.map((unit) => [
      unit.id,
      unit.kind === 'territorial' ? territorialCount : unit.ownCount,
    ]),
  )
  const totals = new Map<number, number>()
  const visiting = new Set<number>()
  const total = (id: number): number => {
    const known = totals.get(id)
    if (known !== undefined) return known
    if (visiting.has(id)) return 0
    visiting.add(id)
    const sum =
      (own.get(id) ?? 0) +
      units
        .filter((unit) => unit.parentId === id)
        .reduce((acc, unit) => acc + total(unit.id), 0)
    totals.set(id, sum)
    return sum
  }
  for (const unit of units) total(unit.id)
  return totals
}
