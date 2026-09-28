import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { Cabinet, CabinetPayload } from '../model/types'

export const cabinetApi = {
  list: (signal?: AbortSignal): Promise<Cabinet[]> =>
    apiGet<Cabinet[]>('/cabinets', { signal }),
  create: (payload: CabinetPayload): Promise<Cabinet> =>
    apiPost<Cabinet>('/cabinets', payload),
  update: (id: number, payload: Partial<CabinetPayload>): Promise<Cabinet> =>
    apiPatch<Cabinet>(`/cabinets/${id}`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/cabinets/${id}`),
}
