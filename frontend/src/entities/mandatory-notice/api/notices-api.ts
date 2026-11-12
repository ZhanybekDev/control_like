import { apiDelete, apiGet, apiPost } from '@/shared/api'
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
  ack: (id: number): Promise<void> => apiPost<void>(`/notices/${id}/ack`, {}),
  candidates: (signal?: AbortSignal): Promise<NoticeCandidate[]> =>
    apiGet<NoticeCandidate[]>('/notices/candidates', { signal }),
  list: (signal?: AbortSignal): Promise<MandatoryNotice[]> =>
    apiGet<MandatoryNotice[]>('/notices', { signal }),
  detail: (id: number, signal?: AbortSignal): Promise<NoticeDetail> =>
    apiGet<NoticeDetail>(`/notices/${id}`, { signal }),
  create: (payload: CreateNoticePayload): Promise<MandatoryNotice> =>
    apiPost<MandatoryNotice>('/notices', payload),
  archive: (id: number): Promise<void> => apiDelete(`/notices/${id}`),
}
