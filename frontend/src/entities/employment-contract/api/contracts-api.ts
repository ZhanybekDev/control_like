import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type {
  CreateContractPayload,
  EmploymentContract,
  TerminateContractPayload,
  UpdateContractPayload,
} from '../model/types'

export const contractsApi = {
  // Реестр — только кадровик и администратор.
  list: (signal?: AbortSignal): Promise<EmploymentContract[]> =>
    apiGet<EmploymentContract[]>('/contracts', { signal }),
  // Свой контракт — любому авторизованному; сотрудник берётся из токена.
  mine: (signal?: AbortSignal): Promise<EmploymentContract | null> =>
    apiGet<EmploymentContract | null>('/contracts/my', { signal }),
  create: (payload: CreateContractPayload): Promise<EmploymentContract> =>
    apiPost<EmploymentContract>('/contracts', payload),
  update: (
    id: number,
    payload: UpdateContractPayload,
  ): Promise<EmploymentContract> =>
    apiPatch<EmploymentContract>(`/contracts/${id}`, payload),
  terminate: (
    id: number,
    payload: TerminateContractPayload,
  ): Promise<EmploymentContract> =>
    apiPost<EmploymentContract>(`/contracts/${id}/terminate`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/contracts/${id}`),
}
