import { apiGet, apiPost } from '@/shared/api'
import type { LoginPayload, SessionUser } from '../model/types'

export const sessionApi = {
  me: (signal?: AbortSignal): Promise<SessionUser> =>
    apiGet<SessionUser>('/auth/me', { signal }),
  login: (payload: LoginPayload): Promise<SessionUser> =>
    apiPost<SessionUser>('/auth/login', payload),
  logout: (): Promise<{ success: boolean }> =>
    apiPost<{ success: boolean }>('/auth/logout', {}),
  changePassword: (
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<void> =>
    apiPost<void>('/users/me/password', { currentPassword, newPassword }),
}
