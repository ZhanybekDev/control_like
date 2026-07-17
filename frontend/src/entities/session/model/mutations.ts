import { useMutation, useQueryClient } from '@tanstack/react-query'
import { sessionApi } from '../api/session-api'
import { sessionKeys } from './queries'
import type { LoginPayload, SessionUser } from './types'

export function useLogin() {
  const qc = useQueryClient()
  return useMutation<SessionUser, Error, LoginPayload>({
    mutationFn: (payload) => sessionApi.login(payload),
    onSuccess: (user) => {
      qc.setQueryData(sessionKeys.me(), user)
    },
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation<{ success: boolean }, Error, void>({
    mutationFn: () => sessionApi.logout(),
    onSuccess: () => {
      // Drop every cached query so protected data never leaks across sessions,
      // then mark the session as logged out without an extra round-trip.
      qc.removeQueries()
      qc.setQueryData(sessionKeys.me(), null)
    },
  })
}
