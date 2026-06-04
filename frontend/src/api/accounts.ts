import { apiDelete, apiGet, apiPatch, apiPost } from './http'

export interface Account {
  id: number
  username: string
  fullName: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  isActive?: boolean
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>

export const accountsApi = {
  list: (): Promise<Account[]> => apiGet<Account[]>('/accounts'),
  create: (payload: CreateAccountPayload): Promise<Account> =>
    apiPost<Account>('/accounts', payload),
  update: (id: number, payload: UpdateAccountPayload): Promise<Account> =>
    apiPatch<Account>(`/accounts/${id}`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/accounts/${id}`),
}
