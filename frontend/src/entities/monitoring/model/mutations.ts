import { useMutation, useQueryClient } from '@tanstack/react-query'
import { monitoringApi } from '../api/monitoring-api'
import { monitoringKeys } from './queries'
import type {
  MonitoredPostDetail,
  RemindCommentsOutcome,
  RemindResult,
  SyncResult,
} from './types'

// Imports the org account's latest posts/reels into monitoring; refetches the
// list so the newly imported items appear.
export function useSyncMonitoredPosts() {
  const qc = useQueryClient()
  return useMutation<SyncResult, Error, void>({
    mutationFn: () => monitoringApi.sync(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
    },
  })
}

export function useAddMonitoredPost() {
  const qc = useQueryClient()
  return useMutation<MonitoredPostDetail, Error, string>({
    mutationFn: (postUrl) => monitoringApi.add(postUrl),
    onSuccess: (post) => {
      qc.setQueryData(monitoringKeys.detail(post.id), post)
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
    },
  })
}

export function useRefreshMonitoredPost() {
  const qc = useQueryClient()
  return useMutation<MonitoredPostDetail, Error, number>({
    mutationFn: (id) => monitoringApi.refresh(id),
    onSuccess: (post) => {
      qc.setQueryData(monitoringKeys.detail(post.id), post)
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
      // A refresh may have appended a new history point.
      void qc.invalidateQueries({ queryKey: monitoringKeys.history(post.id) })
    },
  })
}

// Triggers the WhatsApp "like within 12 hours" reminder broadcast for a post.
// No cache to invalidate — delivery happens server-side; the result reports how
// many recipients were queued.
export function useRemindMonitoredPost() {
  return useMutation<RemindResult, Error, number>({
    mutationFn: (id) => monitoringApi.remind(id),
  })
}

// Напоминание только тем, кто не оставил комментарий. Считается по последнему
// снимку комментариев — свежесть даёт «Обновить», сам вызов в Instagram не ходит.
export function useRemindPostComments() {
  return useMutation<RemindCommentsOutcome, Error, number>({
    mutationFn: (id) => monitoringApi.remindComments(id),
  })
}

export function useRemoveMonitoredPost() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => monitoringApi.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
    },
  })
}
