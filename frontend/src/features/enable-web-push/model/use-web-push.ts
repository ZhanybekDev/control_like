import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentUser, sessionKeys } from '@/entities/session'
import {
  fetchPushKey,
  isWebPushSupported,
  subscribeToPush,
  synchronizePush,
  unsubscribeFromPush,
  setPushDisabled,
} from '@/shared/api'
import { i18next } from '@/shared/i18n'

const pushKeys = {
  key: ['push', 'vapid-key'] as const,
  subscription: (userId: number | undefined) => ['push', 'subscription', userId] as const,
}

export type WebPushState = 'loading' | 'unavailable' | 'denied' | 'off' | 'on'

export function useWebPush() {
  const qc = useQueryClient()
  const user = useCurrentUser().data
  const supported = isWebPushSupported()
  const key = useQuery({
    queryKey: pushKeys.key,
    queryFn: ({ signal }) => fetchPushKey(signal),
    enabled: supported && !!user,
    staleTime: Infinity,
  })
  const subscribed = useQuery({
    queryKey: pushKeys.subscription(user?.id),
    queryFn: async ({ signal }) => {
      if (!user || typeof key.data !== 'string') throw new Error(i18next.t('notifications.push.unavailable'))
      try {
        return await synchronizePush(user.id, key.data, signal)
      } catch (error) {
        if (!signal.aborted) void qc.invalidateQueries({ queryKey: sessionKeys.me() })
        throw error
      }
    },
    enabled: supported && !!user && typeof key.data === 'string',
    staleTime: Infinity,
    retry: false,
  })
  const userId = user?.id
  useEffect(() => {
    if (!supported || !userId) return
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void qc.invalidateQueries({ queryKey: pushKeys.subscription(userId) })
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [qc, supported, userId])

  const refresh = () => qc.invalidateQueries({ queryKey: pushKeys.subscription(userId) })
  const enable = useMutation<void, Error, void>({
    mutationFn: async () => {
      if (!userId || typeof key.data !== 'string')
        throw new Error(i18next.t('notifications.push.notConfigured'))
      await subscribeToPush(key.data, userId)
      await setPushDisabled(userId, false)
    },
    onSettled: refresh,
  })
  const disable = useMutation<void, Error, void>({
    mutationFn: async () => {
      if (!userId) throw new Error(i18next.t('notifications.push.sessionEnded'))
      await setPushDisabled(userId, true)
      await unsubscribeFromPush(userId)
    },
    onSettled: refresh,
  })

  let state: WebPushState
  if (!supported || !user || key.data === null) state = 'unavailable'
  else if (Notification.permission === 'denied') state = 'denied'
  else if (key.isError || subscribed.isError) state = 'off'
  else if (key.isPending || subscribed.isPending) state = 'loading'
  else state = subscribed.data?.browserSubscribed ? 'on' : 'off'

  return {
    state,
    error: enable.error ?? disable.error ?? key.error ?? subscribed.error,
    notificationsEnabled: subscribed.data?.notificationsEnabled ?? false,
    busy: enable.isPending || disable.isPending,
    enable: () => enable.mutate(),
    disable: () => disable.mutate(),
  }
}
