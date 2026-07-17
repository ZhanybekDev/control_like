import { useMutation, useQueryClient } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import { accountKeys } from './queries'
import type { Account, CreateAccountPayload, UpdateAccountPayload } from './types'

export function useCreateAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, CreateAccountPayload>({
    mutationFn: (payload) => accountsApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useUpdateAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, { id: number; payload: UpdateAccountPayload }>({
    mutationFn: ({ id, payload }) => accountsApi.update(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useDeleteAccount() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => accountsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

// Re-checks one account's subscription status and patches just that row in the
// cached list — other cards' statuses and any in-flight refreshes are untouched.
export function useRefreshAccountSubscription() {
  const qc = useQueryClient()
  return useMutation<Account, Error, number>({
    mutationFn: (id) => accountsApi.refreshSubscription(id),
    onSuccess: (updated) => {
      qc.setQueryData<Account[]>(accountKeys.list(), (prev) =>
        prev?.map((account) =>
          account.id === updated.id ? updated : account,
        ),
      )
    },
  })
}
