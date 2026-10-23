import { useMutation, useQueryClient } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import { accountKeys } from './queries'
import type {
  Account,
  AccountRole,
  CreateAccountPayload,
  MyProfilePayload,
  UpdateAccountPayload,
} from './types'

// Self-service: a user saves edits to their OWN profile. Invalidates (not
// setQueryData) the /me account so it refetches the enriched shape — the PATCH
// response is a raw Account without the computed `hasAvatar`, and overwriting the
// cache with it would drop the flag and hide the photo.
export function useUpdateMyAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, MyProfilePayload>({
    mutationFn: (payload) => accountsApi.updateMe(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.me() }),
  })
}

export function useCreateAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, CreateAccountPayload>({
    mutationFn: (payload) => accountsApi.create(payload),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: accountKeys.all }),
        qc.invalidateQueries({ queryKey: ['org'] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]),
  })
}

export function useUpdateAccount() {
  const qc = useQueryClient()
  return useMutation<
    Account,
    Error,
    { id: number; payload: UpdateAccountPayload }
  >({
    mutationFn: ({ id, payload }) => accountsApi.update(id, payload),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: accountKeys.all }),
        qc.invalidateQueries({ queryKey: ['org'] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]),
  })
}

// Assigns a role to the person behind an account (creates their login on first
// promotion). Refetches the list so the new role — and any freshly created
// login — is reflected.
export function useSetAccountRole() {
  const qc = useQueryClient()
  return useMutation<Account, Error, { id: number; role: AccountRole }>({
    mutationFn: ({ id, role }) => accountsApi.setRole(id, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

// Uploads (or replaces) an account's avatar photo, then refetches so the new
// image shows everywhere the account appears.
// Своё фото. Обновляет и карточку «Обо мне», и списки: аватар человека виден
// коллегам в справочнике и в ленте КПД.
export function useUploadMyAvatar() {
  const qc = useQueryClient()
  return useMutation<void, Error, File>({
    mutationFn: (file) => accountsApi.uploadMyAvatar(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useRemoveMyAvatar() {
  const qc = useQueryClient()
  return useMutation<void, Error, void>({
    mutationFn: () => accountsApi.removeMyAvatar(),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useUploadAccountAvatar() {
  const qc = useQueryClient()
  return useMutation<void, Error, { id: number; file: File }>({
    mutationFn: ({ id, file }) => accountsApi.uploadAvatar(id, file),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

// Removes an account's avatar photo (falls back to initials).
export function useRemoveAccountAvatar() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => accountsApi.removeAvatar(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useDeleteAccount() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => accountsApi.remove(id),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: accountKeys.all }),
        qc.invalidateQueries({ queryKey: ['org'] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]),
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
        prev?.map((account) => (account.id === updated.id ? updated : account)),
      )
    },
  })
}
