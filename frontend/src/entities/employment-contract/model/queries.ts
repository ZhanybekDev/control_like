import { useQuery } from '@tanstack/react-query'
import { contractsApi } from '../api/contracts-api'

export const contractKeys = {
  all: ['contracts'] as const,
}

/** Весь реестр. Поиск, фильтр и счётчики считаются из этого списка на клиенте. */
export function useContracts(enabled = true) {
  return useQuery({
    queryKey: contractKeys.all,
    queryFn: ({ signal }) => contractsApi.list(signal),
    enabled,
  })
}
