import { apiGet, apiPatch } from '@/shared/api'
import type { InstagramCookies, InstagramStatus } from '../model/types'

export const instagramApi = {
  status: (signal?: AbortSignal): Promise<InstagramStatus> =>
    apiGet<InstagramStatus>('/instagram/status', { signal }),
  cookies: (signal?: AbortSignal): Promise<InstagramCookies> =>
    apiGet<InstagramCookies>('/instagram/cookies', { signal }),
  updateCookies: (payload: InstagramCookies): Promise<InstagramStatus> =>
    apiPatch<InstagramStatus>('/instagram/cookies', payload),
}
