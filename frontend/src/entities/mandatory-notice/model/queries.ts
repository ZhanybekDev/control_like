import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { noticesApi } from '../api/notices-api'
import type {
  CreateNoticePayload,
  NoticeAnswer,
  MandatoryNotice,
  NoticeCandidate,
  NoticeDetail,
  PendingNotice,
} from './types'

export const noticeKeys = {
  all: ['notices'] as const,
  pending: () => [...noticeKeys.all, 'pending'] as const,
  list: () => [...noticeKeys.all, 'list'] as const,
  detail: (id: number) => [...noticeKeys.all, 'detail', id] as const,
  candidates: () => [...noticeKeys.all, 'candidates'] as const,
}

/**
 * Что ещё не принято. Перепроверяется при возврате на вкладку и раз в пять
 * минут: уведомление, созданное, пока человек сидит на странице, должно
 * появиться, а не ждать перезахода.
 */
export function usePendingNotices() {
  return useQuery<PendingNotice[]>({
    queryKey: noticeKeys.pending(),
    queryFn: ({ signal }) => noticesApi.pending(signal),
    refetchOnWindowFocus: true,
    refetchInterval: 5 * 60 * 1000,
  })
}

/** Убрать уведомление из окна сразу — после перехода в Zoom. */
export function useDismissPending() {
  const qc = useQueryClient()
  return (id: number): void => {
    qc.setQueryData<PendingNotice[]>(noticeKeys.pending(), (current) =>
      current?.filter((notice) => notice.id !== id),
    )
    void qc.invalidateQueries({ queryKey: noticeKeys.list() })
  }
}

export function useNotices() {
  return useQuery<MandatoryNotice[]>({
    queryKey: noticeKeys.list(),
    queryFn: ({ signal }) => noticesApi.list(signal),
  })
}

/** Кого можно выбрать поимённо — действующие сотрудники с логином. */
export function useNoticeCandidates() {
  return useQuery<NoticeCandidate[]>({
    queryKey: noticeKeys.candidates(),
    queryFn: ({ signal }) => noticesApi.candidates(signal),
    staleTime: 5 * 60 * 1000,
  })
}

export function useNoticeDetail(id: number | null) {
  return useQuery<NoticeDetail>({
    queryKey: noticeKeys.detail(id ?? 0),
    queryFn: ({ signal }) => noticesApi.detail(id!, signal),
    enabled: id !== null,
  })
}

/**
 * «Сделал» (у сверки состава — с ответом): уведомление уходит из очереди
 * сразу, не дожидаясь перезапроса.
 */
export function useAckNotice() {
  const qc = useQueryClient()
  return useMutation<void, Error, { id: number; answer?: NoticeAnswer }>({
    mutationFn: ({ id, answer }) => noticesApi.ack(id, answer),
    onSuccess: (_, { id }) => {
      qc.setQueryData<PendingNotice[]>(noticeKeys.pending(), (current) =>
        current?.filter((notice) => notice.id !== id),
      )
      void qc.invalidateQueries({ queryKey: noticeKeys.list() })
    },
  })
}

export function useCreateNotice() {
  const qc = useQueryClient()
  return useMutation<MandatoryNotice, Error, CreateNoticePayload>({
    mutationFn: (payload) => noticesApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: noticeKeys.all }),
  })
}

export function useRefreshZoomReport() {
  const qc = useQueryClient()
  return useMutation<NoticeDetail, Error, number>({
    mutationFn: (id) => noticesApi.refreshZoomReport(id),
    onSuccess: (detail, id) => {
      qc.setQueryData(noticeKeys.detail(id), detail)
      void qc.invalidateQueries({ queryKey: noticeKeys.list() })
    },
  })
}

export function useArchiveNotice() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => noticesApi.archive(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: noticeKeys.all }),
  })
}
