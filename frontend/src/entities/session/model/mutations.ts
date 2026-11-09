import { useMutation, useQueryClient } from '@tanstack/react-query'
import { announceObservedSessionChange } from '@/shared/config'
import { runPushSessionChange, releasePushOnLogout } from '@/shared/api'
import { sessionApi } from '../api/session-api'
import { sessionKeys } from './queries'
import type { CompleteSetupPayload, LoginPayload, SessionUser } from './types'

export function useLogin() {
  const qc = useQueryClient()
  return useMutation<SessionUser, Error, LoginPayload>({
    mutationFn: (payload) => {
      announceObservedSessionChange()
      return runPushSessionChange(() => sessionApi.login(payload))
    },
    onSuccess: (user) => {
      announceObservedSessionChange(true)
      qc.setQueryData(sessionKeys.me(), user)
    },
    onError: () => announceObservedSessionChange(true),
  })
}

// Sets the user's own password after verifying the current one. On success the
// session is refetched so `mustChangePassword` flips to false.
// Мастер первого входа. Инвалидирует сессию: после успеха mustChangePassword и
// missingProfile гаснут, и диалог закрывается сам.
export function useCompleteSetup() {
  const qc = useQueryClient()
  return useMutation<void, Error, CompleteSetupPayload>({
    mutationFn: (payload) => sessionApi.completeSetup(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: sessionKeys.me() }),
  })
}

export function useChangePassword() {
  const qc = useQueryClient()
  return useMutation<void, Error, { currentPassword?: string; newPassword: string }>({
    mutationFn: ({ currentPassword, newPassword }) =>
      sessionApi.changePassword(currentPassword, newPassword),
    onSuccess: () => qc.invalidateQueries({ queryKey: sessionKeys.me() }),
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation<{ success: boolean }, Error, void>({
    mutationFn: () =>
      runPushSessionChange(async () => {
        announceObservedSessionChange()
        // Подписка на уведомления принадлежит браузеру, а не человеку: на общем
        // компьютере следующий вошедший получал бы чужие. Снимается до выхода,
        // но выход от неё не зависит.
        await releasePushOnLogout()
        return sessionApi.logout()
      }),
    onSuccess: () => {
      // Drop every cached query so protected data never leaks across sessions,
      // then mark the session as logged out without an extra round-trip.
      qc.removeQueries()
      qc.setQueryData(sessionKeys.me(), null)
      announceObservedSessionChange(true)
    },
    onError: () => announceObservedSessionChange(true),
  })
}
