import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { realtimeSocket, ServerEvent } from '@/shared/api'
import { useToast } from '@/shared/ui'
import { notificationKeys } from './queries'
import type { NotificationNewEvent, NotificationReadEvent } from './types'

/**
 * Колокольчик и тосты из сокета.
 *
 * Тост — только когда вкладка на экране: иначе его никто не увидит, а
 * сообщит о событии Web Push. Если человек смотрит в тред, сервер
 * уведомление не присылает вовсе — дублировать нечего.
 */
export function useNotificationRealtime(): void {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { t } = useTranslation()
  const navigate = useNavigate()
  // Обработчик вешается один раз, а переводы и навигация — свежие.
  const latest = useRef({ toast, t, navigate })
  useEffect(() => {
    latest.current = { toast, t, navigate }
  })

  useEffect(() => {
    const socket = realtimeSocket()
    const onNew = (event: NotificationNewEvent) => {
      qc.setQueryData(notificationKeys.unread, event.unreadCount)
      void qc.invalidateQueries({ queryKey: notificationKeys.list })
      if (document.visibilityState !== 'visible') return
      const { toast: show, t: translate, navigate: go } = latest.current
      const link = event.notification.link
      show({
        title: event.notification.title,
        description: event.notification.body,
        action: { label: translate('notifications.open'), onSelect: () => go(link) },
      })
    }
    const onRead = (event: NotificationReadEvent) => {
      qc.setQueryData(notificationKeys.unread, event.unreadCount)
      void qc.invalidateQueries({ queryKey: notificationKeys.list })
    }
    socket.on(ServerEvent.NotificationNew, onNew)
    socket.on(ServerEvent.NotificationRead, onRead)
    return () => {
      socket.off(ServerEvent.NotificationNew, onNew)
      socket.off(ServerEvent.NotificationRead, onRead)
    }
  }, [qc])

  // Нажатие на уведомление браузера: service worker выводит открытую вкладку
  // вперёд и просит перейти к событию — роутером, без перезагрузки страницы.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent<unknown>) => {
      const data = event.data
      if (
        typeof data === 'object' &&
        data !== null &&
        'type' in data &&
        data.type === 'open-link' &&
        'link' in data &&
        typeof data.link === 'string'
      ) {
        latest.current.navigate(data.link)
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])
}
