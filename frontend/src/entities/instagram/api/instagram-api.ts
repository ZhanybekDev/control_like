import { apiGet, apiPatch } from '@/shared/api'
import type {
  InstagramCookies,
  InstagramCredentialsStatus,
  InstagramStatus,
  UpdateInstagramCredentials,
} from '../model/types'

export const instagramApi = {
  status: (signal?: AbortSignal): Promise<InstagramStatus> =>
    apiGet<InstagramStatus>('/instagram/status', { signal }),
  cookies: (signal?: AbortSignal): Promise<InstagramCookies> =>
    apiGet<InstagramCookies>('/instagram/cookies', { signal }),
  updateCookies: (payload: InstagramCookies): Promise<InstagramStatus> =>
    apiPatch<InstagramStatus>('/instagram/cookies', payload),
  credentials: (signal?: AbortSignal): Promise<InstagramCredentialsStatus> =>
    apiGet<InstagramCredentialsStatus>('/instagram/credentials', { signal }),
  updateCredentials: (
    payload: UpdateInstagramCredentials,
  ): Promise<InstagramCredentialsStatus> =>
    apiPatch<InstagramCredentialsStatus>('/instagram/credentials', payload),
}
