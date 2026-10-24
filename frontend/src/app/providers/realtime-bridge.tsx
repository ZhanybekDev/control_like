import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { connectRealtime, disconnectRealtime, realtimeSocket, reportVisibility } from '@/shared/api'
import { useChatRealtime, useObservedRealtime } from '@/entities/chat'
import { useNotificationRealtime } from '@/entities/notification'
import { sessionKeys } from '@/entities/session'

/**
 * Живое соединение авторизованной части сайта: открывается при входе,
 * закрывается при выходе. Сообщает серверу, видна ли вкладка, — от этого
 * зависит, придёт уведомление тостом или через Web Push.
 */
export function RealtimeBridge() {
  const qc = useQueryClient()
  useChatRealtime()
  useObservedRealtime()
  useNotificationRealtime()

  useEffect(() => {
    const onVisibility = () => reportVisibility(document.visibilityState === 'visible')
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)

    // Сервер отказал в рукопожатии — сессия кончилась или логин отключён.
    // Перечитанная сессия уведёт на страницу входа, как при любом 401.
    const socket = realtimeSocket()
    const onRefused = (error: Error) => {
      if (error.message === 'unauthorized') {
        void qc.invalidateQueries({ queryKey: sessionKeys.all })
      }
    }
    socket.on('connect_error', onRefused)
    connectRealtime()
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      socket.off('connect_error', onRefused)
      disconnectRealtime()
    }
  }, [qc])

  return null
}
