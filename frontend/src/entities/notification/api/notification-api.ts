import { apiGet, apiPost } from '@/shared/api'
import type { NotificationPage } from '../model/types'

export const notificationApi = {
  list: (beforeId: number | null, signal?: AbortSignal) =>
    apiGet<NotificationPage>(
      `/notifications${beforeId === null ? '' : `?beforeId=${beforeId}`}`,
      { signal },
    ),
  unreadCount: (signal?: AbortSignal) =>
    apiGet<{ unreadCount: number }>('/notifications/unread-count', { signal }),
  read: (id: number) =>
    apiPost<{ unreadCount: number }>(`/notifications/${id}/read`, {}),
  readAll: () => apiPost<{ unreadCount: number }>('/notifications/read-all', {}),
}
