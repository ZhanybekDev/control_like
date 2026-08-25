import { useQuery } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { sessionApi } from '../api/session-api'
import type { Permission } from '@/entities/role'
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

// Есть ли у текущего пользователя право. Роль с полным доступом отвечает «да»
// на любое, включая права, которых ещё нет в каталоге, — так же, как это делает
// PermissionsGuard на сервере.
//
// Прятать по праву — это удобство, а не защита: решение принимает сервер, и
// маршрут остаётся закрытым, даже если кнопку показать. См. docs/ROLES.md.
export function useHasPermission(permission: Permission): boolean {
  const user = useCurrentUser().data
  if (!user) return false
  return user.isSuperuser || user.permissions.includes(permission)
}
