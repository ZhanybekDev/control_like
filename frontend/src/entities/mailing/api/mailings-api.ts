import { apiDelete, apiGet, apiPost, apiPut } from '@/shared/api'
import type { Mailing, SaveMailingPayload } from '../model/types'

export const mailingsApi = {
  list: (signal?: AbortSignal): Promise<Mailing[]> =>
    apiGet<Mailing[]>('/mailings/custom', { signal }),
  create: (payload: SaveMailingPayload): Promise<Mailing> =>
    apiPost<Mailing>('/mailings/custom', payload),
  update: (id: number, payload: SaveMailingPayload): Promise<Mailing> =>
    apiPut<Mailing>(`/mailings/custom/${id}`, payload),
  remove: (id: number): Promise<void> =>
    apiDelete(`/mailings/custom/${id}`),
  send: (id: number): Promise<Mailing> =>
    apiPost<Mailing>(`/mailings/custom/${id}/send`, {}),
  cancel: (id: number): Promise<Mailing> =>
    apiPost<Mailing>(`/mailings/custom/${id}/cancel`, {}),
}
