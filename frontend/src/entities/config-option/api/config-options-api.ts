import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { ConfigOption, CreateConfigOptionPayload, SubdivisionRegion } from '../model/types'

export const configOptionsApi = {
  // Public — the registration form needs the picklists before login.
  list: (signal?: AbortSignal): Promise<ConfigOption[]> =>
    apiGet<ConfigOption[]>('/config-options', { signal }),
  regions: (signal?: AbortSignal): Promise<SubdivisionRegion[]> => apiGet('/subdivision-regions', { signal }),
  createRegion: (name: string): Promise<SubdivisionRegion> => apiPost('/subdivision-regions', { name }),
  updateRegion: (id: number, name: string): Promise<SubdivisionRegion> => apiPatch(`/subdivision-regions/${id}`, { name }),
  removeRegion: (id: number): Promise<void> => apiDelete(`/subdivision-regions/${id}`),
  create: (payload: CreateConfigOptionPayload): Promise<ConfigOption> =>
    apiPost<ConfigOption>('/config-options', payload),
  update: (id: number, value: string, regionId?: number | null): Promise<ConfigOption> =>
    apiPatch<ConfigOption>(`/config-options/${id}`, { value, ...(regionId !== undefined ? { regionId } : {}) }),
  remove: (id: number): Promise<void> =>
    apiDelete(`/config-options/${id}`),
}
