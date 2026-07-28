import { useQuery } from '@tanstack/react-query'
import { configOptionsApi } from '../api/config-options-api'

export const configOptionKeys = {
  all: ['config-options'] as const,
}

export function useConfigOptions() {
  return useQuery({
    queryKey: configOptionKeys.all,
    queryFn: ({ signal }) => configOptionsApi.list(signal),
  })
}
