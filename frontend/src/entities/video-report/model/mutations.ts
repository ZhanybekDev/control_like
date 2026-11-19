import { useMutation, useQueryClient } from '@tanstack/react-query'
import { myKpdKeys } from '@/entities/kpd'
import { videoReportsApi } from '../api/video-reports-api'
import { videoReportKeys } from './queries'
import type {
  RecordingSession,
  SubmitVideoReportInput,
  VideoCaseState,
  VideoReportView,
} from './types'

/**
 * Сессия записи под номер дела. Закрытое дело — 409 `CASE_CLOSED`, и камера
 * не открывается.
 */
export function useStartRecording() {
  return useMutation<RecordingSession, Error, { caseNumber: string }>({
    mutationFn: ({ caseNumber }) => videoReportsApi.startSession(caseNumber),
  })
}

/**
 * Отправка снятого видео. Сбрасывается и свой КПД: первое видео дня делает
 * день сданным, а сводка по видео — это текст КПД на Главной, в разделе «КПД»
 * и в Mini App.
 */
export function useSubmitVideoReport() {
  const qc = useQueryClient()
  return useMutation<VideoReportView, Error, SubmitVideoReportInput>({
    mutationKey: videoReportKeys.submit(),
    mutationFn: (input) => videoReportsApi.submit(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: videoReportKeys.me() })
      void qc.invalidateQueries({ queryKey: myKpdKeys.all })
    },
  })
}

/** Закрыть или снова открыть дело. Меняются все видео этого дела в списке. */
export function useSetVideoCaseClosed() {
  const qc = useQueryClient()
  return useMutation<VideoCaseState, Error, { caseId: number; closed: boolean }>({
    mutationFn: ({ caseId, closed }) => videoReportsApi.setCaseClosed(caseId, closed),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: videoReportKeys.admin() })
    },
  })
}

/**
 * Удалить видео закрытого дела. Список перечитывается и при отказе: дело
 * могли открыть в соседней вкладке, и кнопка должна это показать.
 */
export function useDeleteVideoMedia() {
  const qc = useQueryClient()
  return useMutation<void, Error, { id: string }>({
    mutationFn: ({ id }) => videoReportsApi.deleteMedia(id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: videoReportKeys.admin() })
    },
  })
}
