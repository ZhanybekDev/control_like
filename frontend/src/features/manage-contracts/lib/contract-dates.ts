import { pad } from '@/shared/lib'

const MILLIS_PER_DAY = 24 * 60 * 60 * 1000

function partsOf(iso: string): [number, number, number] {
  const [year, month, day] = iso.split('-').map(Number)
  return [year, month, day]
}

function isoOf(millis: number): string {
  const date = new Date(millis)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * Прибавляет месяцы к календарной дате, зажимая день по последнему числу
 * месяца.
 *
 * Без зажима 31 января + 1 месяц дало бы 31 февраля, а `Date` молча превратил
 * бы это в 3 марта — дата уехала бы на несколько дней, и объяснить её было бы
 * некому.
 */
export function addMonths(iso: string, months: number): string {
  const [year, month, day] = partsOf(iso)
  const shifted = month - 1 + months
  const targetYear = year + Math.floor(shifted / 12)
  const targetMonth = ((shifted % 12) + 12) % 12

  // Нулевой день следующего месяца — последнее число текущего.
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()

  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = partsOf(iso)
  return isoOf(Date.UTC(year, month - 1, day) + days * MILLIS_PER_DAY)
}

/**
 * Дата окончания контракта, начатого в `startIso` и заключённого на `months`
 * месяцев.
 *
 * Это день ПЕРЕД тем же числом через N месяцев: контракт с 1 июня на три месяца
 * заканчивается 31 августа, а не 1 сентября — иначе первый день следующего
 * периода оказался бы занят предыдущим контрактом, и продление упёрлось бы в
 * запрет пересечения.
 */
export function contractEndAfterMonths(
  startIso: string,
  months: number,
): string {
  return addDays(addMonths(startIso, months), -1)
}
