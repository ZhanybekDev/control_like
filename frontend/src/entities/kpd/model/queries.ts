import { useQuery } from '@tanstack/react-query'
import { myKpdApi } from '../api/my-kpd-api'

export const myKpdKeys = {
  all: ['kpd', 'me'] as const,
}

export function useMyKpdToday() {
  return useQuery({
    queryKey: myKpdKeys.all,
    queryFn: ({ signal }) => myKpdApi.today(signal),
  })
}
