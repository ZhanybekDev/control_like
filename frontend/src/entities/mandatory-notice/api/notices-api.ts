import { apiDelete, apiGet, apiPost, apiUrl } from '@/shared/api'
import type {
  CreateNoticePayload,
  MandatoryNotice,
  NoticeCandidate,
  NoticeDetail,
  PendingNotice,
} from '../model/types'

export const noticesApi = {
  pending: (signal?: AbortSignal): Promise<PendingNotice[]> =>
    apiGet<PendingNotice[]>('/notices/pending', { signal }),
  /** «Войти в Zoom»: сайт отмечает переход и перенаправляет на личную ссылку. */
  zoomJoinUrl: (id: number): string => apiUrl(`/notices/${id}/zoom`),
  ack: (id: number): Promise<void> => apiPost<void>(`/notices/${id}/ack`, {}),
  candidates: (signal?: AbortSignal): Promise<NoticeCandidate[]> =>
    apiGet<NoticeCandidate[]>('/notices/candidates', { signal }),
  list: (signal?: AbortSignal): Promise<MandatoryNotice[]> =>
    apiGet<MandatoryNotice[]>('/notices', { signal }),
  detail: (id: number, signal?: AbortSignal): Promise<NoticeDetail> =>
    apiGet<NoticeDetail>(`/notices/${id}`, { signal }),
  create: (payload: CreateNoticePayload): Promise<MandatoryNotice> =>
    apiPost<MandatoryNotice>('/notices', payload),
  /** Забрать отчёт Zoom об участниках сейчас. */
  refreshZoomReport: (id: number): Promise<NoticeDetail> =>
    apiPost<NoticeDetail>(`/notices/${id}/zoom-report`, {}),
  archive: (id: number): Promise<void> => apiDelete(`/notices/${id}`),
}
