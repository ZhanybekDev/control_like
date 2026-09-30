import { useQuery } from '@tanstack/react-query'
import { myKpdApi } from '../api/my-kpd-api'

export const myKpdKeys = {
  all: ['kpd', 'me'] as const,
  today: () => [...myKpdKeys.all, 'today'] as const,
  days: (month: string) => [...myKpdKeys.all, 'days', month] as const,
  day: (day: string) => [...myKpdKeys.all, 'day', day] as const,
}

export function useMyKpdToday() {
  return useQuery({
    queryKey: myKpdKeys.today(),
    queryFn: ({ signal }) => myKpdApi.today(signal),
  })
}

/** Свои дни месяца ('ГГГГ-ММ'), свежие сверху. */
export function useMyKpdDays(month: string) {
  return useQuery({
    queryKey: myKpdKeys.days(month),
    queryFn: ({ signal }) => myKpdApi.days(month, signal),
  })
}

/** Свой КПД за день; null — день ещё не выбран, запроса нет. */
export function useMyKpdDay(day: string | null) {
  return useQuery({
    queryKey: myKpdKeys.day(day ?? ''),
    queryFn: ({ signal }) => myKpdApi.day(day as string, signal),
    enabled: day !== null,
  })
}
