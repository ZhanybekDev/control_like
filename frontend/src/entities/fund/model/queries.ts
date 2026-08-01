import { useQuery } from '@tanstack/react-query'
import { fundApi } from '../api/fund-api'

export const fundKeys = {
  all: ['fund'] as const,
  settings: () => [...fundKeys.all, 'settings'] as const,
  contributions: (period: string) =>
    [...fundKeys.all, 'contributions', period] as const,
}

export function useFundSettings() {
  return useQuery({
    queryKey: fundKeys.settings(),
    queryFn: ({ signal }) => fundApi.listSettings(signal),
  })
}

export function useFundContributions(period: string) {
  return useQuery({
    queryKey: fundKeys.contributions(period),
    queryFn: ({ signal }) => fundApi.listContributions(period, signal),
  })
}
