import { apiDelete, apiGet, apiPost } from '@/shared/api'
import type {
  MonitoredPostDetail,
  MonitoredPostHistoryItem,
  MonitoredPostSummary,
  RemindCommentsOutcome,
  RemindResult,
  SyncResult,
} from '../model/types'

export const monitoringApi = {
  list: (signal?: AbortSignal): Promise<MonitoredPostSummary[]> =>
    apiGet<MonitoredPostSummary[]>('/monitoring', { signal }),
  get: (id: number, signal?: AbortSignal): Promise<MonitoredPostDetail> =>
    apiGet<MonitoredPostDetail>(`/monitoring/${id}`, { signal }),
  history: (
    id: number,
    signal?: AbortSignal,
  ): Promise<MonitoredPostHistoryItem[]> =>
    apiGet<MonitoredPostHistoryItem[]>(`/monitoring/${id}/history`, { signal }),
  add: (postUrl: string): Promise<MonitoredPostDetail> =>
    apiPost<MonitoredPostDetail>('/monitoring', { postUrl }),
  sync: (): Promise<SyncResult> =>
    apiPost<SyncResult>('/monitoring/sync', {}),
  refresh: (id: number): Promise<MonitoredPostDetail> =>
    apiPost<MonitoredPostDetail>(`/monitoring/${id}/refresh`, {}),
  remind: (id: number): Promise<RemindResult> =>
    apiPost<RemindResult>(`/monitoring/${id}/remind`, {}),
  remindComments: (id: number): Promise<RemindCommentsOutcome> =>
    apiPost<RemindCommentsOutcome>(`/monitoring/${id}/remind-comments`, {}),
  remove: (id: number): Promise<void> => apiDelete(`/monitoring/${id}`),
}
