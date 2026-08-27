import { useQuery } from '@tanstack/react-query'
import { mailingsApi } from '../api/mailings-api'

export const mailingKeys = {
  all: ['mailings'] as const,
}

export function useMailings() {
  return useQuery({
    queryKey: mailingKeys.all,
    queryFn: ({ signal }) => mailingsApi.list(signal),
  })
}
