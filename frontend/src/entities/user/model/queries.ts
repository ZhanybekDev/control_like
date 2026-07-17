import { useQuery } from '@tanstack/react-query'
import { usersApi } from '../api/users-api'
import type { AppUser } from './types'

export const userKeys = {
  all: ['users'] as const,
  me: () => [...userKeys.all, 'me'] as const,
  list: () => [...userKeys.all, 'list'] as const,
}

// The current user's own profile (login, role, member-since).
export function useMyProfile() {
  return useQuery<AppUser>({
    queryKey: userKeys.me(),
    queryFn: ({ signal }) => usersApi.me(signal),
  })
}

// Admin-only list of all users. Pass `enabled: false` for non-admins so it never
// fires a request the backend would reject with 403.
export function useUsers(enabled: boolean) {
  return useQuery<AppUser[]>({
    queryKey: userKeys.list(),
    queryFn: ({ signal }) => usersApi.list(signal),
    enabled,
  })
}
