import { useQuery } from '@tanstack/react-query'
import { fundApi } from '../api/fund-api'

export const fundKeys = {
  all: ['fund'] as const,
  settings: () => [...fundKeys.all, 'settings'] as const,
}

export function useFundSettings() {
  return useQuery({
    queryKey: fundKeys.settings(),
    queryFn: ({ signal }) => fundApi.listSettings(signal),
  })
}
