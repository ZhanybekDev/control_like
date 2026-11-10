import { apiGet, apiPatch, apiPut } from '@/shared/api'
import type {
  InstagramCookies,
  InstagramCredentialsStatus,
  InstagramGraphStatus,
  InstagramProfile,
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
  graphStatus: (signal?: AbortSignal): Promise<InstagramGraphStatus> =>
    apiGet<InstagramGraphStatus>('/instagram/graph/status', { signal }),
  profile: (signal?: AbortSignal): Promise<InstagramProfile> =>
    apiGet<InstagramProfile>('/instagram/graph/profile', { signal }),
  updateGraphToken: (token: string): Promise<InstagramGraphStatus> =>
    apiPut<InstagramGraphStatus>('/instagram/graph/token', { token }),
}
