import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { sessionKeys } from '@/entities/session'
import { rolesApi } from '../api/roles-api'
import { roleKeys } from './queries'
import type { Permission } from '@/shared/model'
import type { CreateRolePayload, Role } from './types'

// Права сервер читает из базы на каждый запрос, но сессия на фронте лежит в
// кэше: без сброса `sessionKeys` администратор, поправивший собственную роль,
// продолжал бы видеть прежние пункты меню до перезагрузки страницы.
const refresh = (qc: QueryClient): void => {
  void qc.invalidateQueries({ queryKey: roleKeys.all })
  void qc.invalidateQueries({ queryKey: sessionKeys.me() })
}

export function useCreateRole() {
  const qc = useQueryClient()
  return useMutation<Role, Error, CreateRolePayload>({
    mutationFn: (payload) => rolesApi.create(payload),
    onSuccess: () => refresh(qc),
  })
}

export function useRenameRole() {
  const qc = useQueryClient()
  return useMutation<Role, Error, { id: number; name: string }>({
    mutationFn: ({ id, name }) => rolesApi.rename(id, name),
    onSuccess: () => refresh(qc),
  })
}

export function useSetRoleWritesKpd() {
  const qc = useQueryClient()
  return useMutation<Role, Error, { id: number; name: string; writesKpd: boolean }>({
    mutationFn: ({ id, name, writesKpd }) =>
      rolesApi.setWritesKpd(id, name, writesKpd),
    onSuccess: () => refresh(qc),
  })
}

export function useSetRolePermissions() {
  const qc = useQueryClient()
  return useMutation<Role, Error, { id: number; permissions: Permission[] }>({
    mutationFn: ({ id, permissions }) => rolesApi.setPermissions(id, permissions),
    onSuccess: () => refresh(qc),
  })
}

export function useDeleteRole() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => rolesApi.remove(id),
    onSuccess: () => refresh(qc),
  })
}
