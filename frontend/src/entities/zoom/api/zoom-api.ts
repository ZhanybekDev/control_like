import { apiGet, apiPut } from '@/shared/api'
import type { ZoomCredentialsPayload, ZoomStatus } from '../model/types'

export const zoomApi = {
  status: (signal?: AbortSignal): Promise<ZoomStatus> =>
    apiGet<ZoomStatus>('/zoom/status', { signal }),
  save: (payload: ZoomCredentialsPayload): Promise<ZoomStatus> =>
    apiPut<ZoomStatus>('/zoom/credentials', payload),
}
