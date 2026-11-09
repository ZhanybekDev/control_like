import { apiDelete, apiGet, apiPost } from '@/shared/api'
import type {
  MonitoredPostDetail,
  MonitoredPostSummary,
  RemindCommentsOutcome,
  SyncResult,
} from '../model/types'

export const monitoringApi = {
  list: (signal?: AbortSignal): Promise<MonitoredPostSummary[]> =>
    apiGet<MonitoredPostSummary[]>('/monitoring', { signal }),
  get: (id: number, signal?: AbortSignal): Promise<MonitoredPostDetail> =>
    apiGet<MonitoredPostDetail>(`/monitoring/${id}`, { signal }),
  add: (postUrl: string): Promise<MonitoredPostDetail> =>
    apiPost<MonitoredPostDetail>('/monitoring', { postUrl }),
  sync: (): Promise<SyncResult> =>
    apiPost<SyncResult>('/monitoring/sync', {}),
  refresh: (id: number): Promise<MonitoredPostDetail> =>
    apiPost<MonitoredPostDetail>(`/monitoring/${id}/refresh`, {}),
  remindComments: (id: number): Promise<RemindCommentsOutcome> =>
    apiPost<RemindCommentsOutcome>(`/monitoring/${id}/remind-comments`, {}),
  remove: (id: number): Promise<void> => apiDelete(`/monitoring/${id}`),
}
