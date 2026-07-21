import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import type { Account } from './types'

export const accountKeys = {
  all: ['accounts'] as const,
  list: () => [...accountKeys.all, 'list'] as const,
  me: () => [...accountKeys.all, 'me'] as const,
}

export function useAccounts() {
  return useQuery<Account[]>({
    queryKey: accountKeys.list(),
    queryFn: ({ signal }) => accountsApi.list(signal),
  })
}

// The caller's own account for the about-me page. `null` = no linked account
// (e.g. a bare admin login) — a real state the page renders, not an error.
export function useMyAccount() {
  return useQuery<Account | null>({
    queryKey: accountKeys.me(),
    queryFn: ({ signal }) => accountsApi.getMe(signal),
  })
}
