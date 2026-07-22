import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type {
  AppUser,
  AssignableUser,
  CreateUserPayload,
  UserRole,
} from '../model/types'

export const usersApi = {
  me: (signal?: AbortSignal): Promise<AppUser> =>
    apiGet<AppUser>('/users/me', { signal }),
  list: (signal?: AbortSignal): Promise<AppUser[]> =>
    apiGet<AppUser[]>('/users', { signal }),
  assignable: (signal?: AbortSignal): Promise<AssignableUser[]> =>
    apiGet<AssignableUser[]>('/users/assignable', { signal }),
  create: (payload: CreateUserPayload): Promise<AppUser> =>
    apiPost<AppUser>('/users', payload),
  updateRole: (id: number, role: UserRole): Promise<AppUser> =>
    apiPatch<AppUser>(`/users/${id}/role`, { role }),
  remove: (id: number): Promise<void> => apiDelete(`/users/${id}`),
}
