import { useMutation, useQueryClient } from '@tanstack/react-query'
import { instagramKeys } from '@/entities/instagram'
import { monitoringApi } from '../api/monitoring-api'
import { monitoringKeys } from './queries'
import type {
  MonitoredPostDetail,
  RemindCommentsOutcome,
  SyncResult,
} from './types'

// Синхронизация постов через официальный API. Список перечитывается и при
// ошибке: посты вставляются до обхода комментариев, и прерванный прогон (лимит,
// токен, 504 от прокси) уже мог их добавить — сами они не появятся. Статус
// официального API тоже: прогон записал в него время и ошибку, а сообщение об
// итоге отправляет администратора именно туда.
export function useSyncMonitoredPosts() {
  const qc = useQueryClient()
  return useMutation<SyncResult, Error, void>({
    mutationFn: () => monitoringApi.sync(),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
      void qc.invalidateQueries({ queryKey: instagramKeys.graphStatus() })
    },
  })
}

// Список перечитывается и при ошибке: метаданные записаны до комментариев —
// пост вставляется до их обхода, и при сбое Graph на комментариях он уже в
// мониторинге, хотя ответ — ошибка.
export function useAddMonitoredPost() {
  const qc = useQueryClient()
  return useMutation<MonitoredPostDetail, Error, string>({
    mutationFn: (postUrl) => monitoringApi.add(postUrl),
    onSuccess: (post) => {
      qc.setQueryData(monitoringKeys.detail(post.id), post)
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
    },
  })
}

// Пост перечитывается и при ошибке: метаданные записаны до комментариев, и при
// сбое Graph на комментариях они уже свежие, хотя ответ — ошибка.
export function useRefreshMonitoredPost() {
  const qc = useQueryClient()
  return useMutation<MonitoredPostDetail, Error, number>({
    mutationFn: (id) => monitoringApi.refresh(id),
    onSuccess: (post) => {
      qc.setQueryData(monitoringKeys.detail(post.id), post)
    },
    onSettled: (_post, _error, id) => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.detail(id) })
      void qc.invalidateQueries({ queryKey: monitoringKeys.list() })
    },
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
