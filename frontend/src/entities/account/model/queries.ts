import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import type { Account } from './types'

export const accountKeys = {
  all: ['accounts'] as const,
  list: () => [...accountKeys.all, 'list'] as const,
}

export function useAccounts() {
  return useQuery<Account[]>({
    queryKey: accountKeys.list(),
    queryFn: ({ signal }) => accountsApi.list(signal),
  })
}
