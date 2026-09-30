import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  currentPushSubscription,
  fetchPushKey,
  isWebPushSupported,
  sendSubscription,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/shared/api'

const pushKeys = {
  key: ['push', 'vapid-key'] as const,
  subscription: ['push', 'subscription'] as const,
}

/**
 * - `unavailable` — браузер не умеет Web Push или сервер его не настроил:
 *   переключателя нет вовсе;
 * - `denied` — человек запретил уведомления сайту, вернуть может только он в
 *   настройках браузера;
 * - `off` / `on` — этот браузер не подписан / подписан.
 */
export type WebPushState = 'loading' | 'unavailable' | 'denied' | 'off' | 'on'

export function useWebPush() {
  const qc = useQueryClient()
  const supported = isWebPushSupported()

  const key = useQuery({
    queryKey: pushKeys.key,
    queryFn: ({ signal }) => fetchPushKey(signal),
    enabled: supported,
    staleTime: Infinity,
  })
  // Подписка живёт в браузере. Если она есть, сервер узнаёт о ней заново —
  // и за тем, кто вошёл сейчас: строку на сервере могли потерять (удалили
  // при отказе push-сервиса), а браузер — отдать другому сотруднику.
  const subscribed = useQuery({
    queryKey: pushKeys.subscription,
    queryFn: async () => {
      const subscription = await currentPushSubscription()
      if (subscription) await sendSubscription(subscription)
      return subscription !== null
    },
    enabled: supported && typeof key.data === 'string',
    staleTime: Infinity,
  })

  const refresh = () => qc.invalidateQueries({ queryKey: pushKeys.subscription })
  const enable = useMutation<void, Error, void>({
    mutationFn: async () => {
      if (typeof key.data !== 'string') throw new Error('Web Push на сервере не настроен')
      await subscribeToPush(key.data)
    },
    onSettled: refresh,
  })
  const disable = useMutation<void, Error, void>({
    mutationFn: unsubscribeFromPush,
    onSettled: refresh,
  })

  let state: WebPushState
  if (!supported || key.data === null) state = 'unavailable'
  else if (key.isPending || subscribed.isPending) state = 'loading'
  else if (Notification.permission === 'denied') state = 'denied'
  else state = subscribed.data ? 'on' : 'off'

  return {
    state,
    error: enable.error ?? disable.error ?? key.error ?? subscribed.error,
    busy: enable.isPending || disable.isPending,
    enable: () => enable.mutate(),
    disable: () => disable.mutate(),
  }
}
