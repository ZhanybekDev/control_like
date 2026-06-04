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
