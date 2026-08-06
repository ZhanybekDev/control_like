import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { ConfigOption, CreateConfigOptionPayload } from '../model/types'

export const configOptionsApi = {
  // Public — the registration form needs the picklists before login.
  list: (signal?: AbortSignal): Promise<ConfigOption[]> =>
    apiGet<ConfigOption[]>('/config-options', { signal }),
  create: (payload: CreateConfigOptionPayload): Promise<ConfigOption> =>
    apiPost<ConfigOption>('/config-options', payload),
  update: (id: number, value: string): Promise<ConfigOption> =>
    apiPatch<ConfigOption>(`/config-options/${id}`, { value }),
  remove: (id: number): Promise<void> =>
    apiDelete(`/config-options/${id}`),
}
