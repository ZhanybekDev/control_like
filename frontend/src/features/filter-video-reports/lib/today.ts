import { toDateValue } from '@/shared/lib'
import { todayInAppZone } from '@/entities/account'

/** Сегодня по Бишкеку, 'ГГГГ-ММ-ДД' — день видеоотчётов по умолчанию. */
export function videoReportsToday(now = new Date()): string {
  const { year, month, day } = todayInAppZone(now)
  return toDateValue(year, month, day)
}
