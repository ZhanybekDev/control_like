import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { notificationApi } from '../api/notification-api'

export const notificationKeys = {
  all: ['notifications'] as const,
  list: ['notifications', 'list'] as const,
  unread: ['notifications', 'unread'] as const,
}

/** Число на бейдже колокольчика. Дальше его держит сокет. */
export function useUnreadNotifications() {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: async ({ signal }) =>
      (await notificationApi.unreadCount(signal)).unreadCount,
  })
}

export function useNotifications(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam, signal }) => notificationApi.list(pageParam, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (page) =>
      page.hasMore && page.items.length > 0
        ? page.items[page.items.length - 1].id
        : undefined,
    enabled,
  })
}

export function useReadNotification() {
  const qc = useQueryClient()
  return useMutation<{ unreadCount: number }, Error, number>({
    mutationFn: (id) => notificationApi.read(id),
    onSuccess: ({ unreadCount }) => {
      qc.setQueryData(notificationKeys.unread, unreadCount)
      void qc.invalidateQueries({ queryKey: notificationKeys.list })
    },
  })
}

export function useReadAllNotifications() {
  const qc = useQueryClient()
  return useMutation<{ unreadCount: number }, Error, void>({
    mutationFn: () => notificationApi.readAll(),
    onSuccess: ({ unreadCount }) => {
      qc.setQueryData(notificationKeys.unread, unreadCount)
      void qc.invalidateQueries({ queryKey: notificationKeys.list })
    },
  })
}
