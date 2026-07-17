import { APP_TIME_ZONE } from '@/shared/lib'

// Short RU date+time in Bishkek time for "last checked" labels, e.g. "13.06 18:42".
export function formatCheckedAt(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Grouped count for likes/comments, e.g. 12345 → "12 345".
export function formatCount(value: number): string {
  return value.toLocaleString('ru-RU')
}
