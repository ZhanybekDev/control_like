import { useMutation, useQueryClient } from '@tanstack/react-query'
import { usersApi } from '../api/users-api'
import { userKeys } from './queries'
import type { AppUser, CreateUserPayload, UserRole } from './types'

export function useCreateUser() {
  const qc = useQueryClient()
  return useMutation<AppUser, Error, CreateUserPayload>({
    mutationFn: (payload) => usersApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.list() }),
  })
}

export function useUpdateUserRole() {
  const qc = useQueryClient()
  return useMutation<AppUser, Error, { id: number; role: UserRole }>({
    mutationFn: ({ id, role }) => usersApi.updateRole(id, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.list() }),
  })
}

export function useDeleteUser() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => usersApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.list() }),
  })
}
