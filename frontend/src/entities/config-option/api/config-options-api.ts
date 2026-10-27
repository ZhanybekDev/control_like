import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { ConfigOption, CreateConfigOptionPayload, SubdivisionRegion, UpdateConfigOptionPayload } from '../model/types'

export const configOptionsApi = {
  details: (signal?: AbortSignal) =>
    apiGet<ConfigOption[]>('/config-options/details', { signal }),
  // Public — the registration form needs the picklists before login.
  list: (signal?: AbortSignal): Promise<ConfigOption[]> =>
    apiGet<ConfigOption[]>('/config-options', { signal }),
  regions: (signal?: AbortSignal): Promise<SubdivisionRegion[]> => apiGet('/subdivision-regions', { signal }),
  create: (payload: CreateConfigOptionPayload): Promise<ConfigOption> =>
    apiPost<ConfigOption>('/config-options', payload),
  update: (id: number, payload: UpdateConfigOptionPayload): Promise<ConfigOption> =>
    apiPatch<ConfigOption>(`/config-options/${id}`, payload),
  remove: (id: number): Promise<void> =>
    apiDelete(`/config-options/${id}`),
}
