import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/shared/api'
import type { Permission, PermissionCatalog } from '@/shared/model'
import type { CreateRolePayload, Role } from '../model/types'

export const rolesApi = {
  list: (signal?: AbortSignal): Promise<Role[]> =>
    apiGet<Role[]>('/roles', { signal }),
  catalog: (signal?: AbortSignal): Promise<PermissionCatalog> =>
    apiGet<PermissionCatalog>('/roles/permissions', { signal }),
  create: (payload: CreateRolePayload): Promise<Role> =>
    apiPost<Role>('/roles', payload),
  rename: (id: number, name: string): Promise<Role> =>
    apiPatch<Role>(`/roles/${id}`, { name }),
  // Название уходит вместе с признаком: PATCH на роли требует имя, а слать
  // отдельную ручку ради одной галочки — лишний маршрут.
  setWritesKpd: (id: number, name: string, writesKpd: boolean): Promise<Role> =>
    apiPatch<Role>(`/roles/${id}`, { name, writesKpd }),
  // PUT, а не PATCH: уходит полный набор прав роли и заменяет прежний целиком,
  // иначе два администратора, правящие одну роль, затирали бы правки друг друга.
  setPermissions: (id: number, permissions: Permission[]): Promise<Role> =>
    apiPut<Role>(`/roles/${id}/permissions`, { permissions }),
  remove: (id: number): Promise<void> => apiDelete(`/roles/${id}`),
}
