import { useQuery } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { sessionApi } from '../api/session-api'
import type { SessionUser } from './types'

export const sessionKeys = {
  all: ['session'] as const,
  me: () => [...sessionKeys.all, 'me'] as const,
}

// Source of truth for auth state: resolves to the user when logged in, null on 401.
// Any other error propagates so the UI can surface a real failure.
export function useCurrentUser() {
  return useQuery<SessionUser | null>({
    queryKey: sessionKeys.me(),
    queryFn: async ({ signal }) => {
      try {
        return await sessionApi.me(signal)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    retry: false,
    staleTime: Infinity,
  })
}

// Whether the current user may perform mutations. Only admins can; regular
// users get a read-only UI (and the backend rejects their writes with 403).
// Остаётся строгим: появление роли `hr` прав администратора никому не добавляет.
export function useIsAdmin(): boolean {
  return useCurrentUser().data?.role === 'admin'
}

// Доступ к реестру контрактов: кадровик и администратор. Тот же список ролей,
// что и в `@Roles('admin', 'hr')` на сервере — здесь он только прячет пункт
// меню, решение принимает бэкенд.
export function useCanManageContracts(): boolean {
  const role = useCurrentUser().data?.role
  return role === 'admin' || role === 'hr'
}
