import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { Account, CreateAccountPayload, UpdateAccountPayload } from '../model/types'

export const accountsApi = {
  list: (signal?: AbortSignal): Promise<Account[]> =>
    apiGet<Account[]>('/accounts', { signal }),
  create: (payload: CreateAccountPayload): Promise<Account> =>
    apiPost<Account>('/accounts', payload),
  update: (id: number, payload: UpdateAccountPayload): Promise<Account> =>
    apiPatch<Account>(`/accounts/${id}`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/accounts/${id}`),
  refreshSubscription: (id: number): Promise<Account> =>
    apiPost<Account>(`/accounts/${id}/subscription/refresh`, {}),
}
