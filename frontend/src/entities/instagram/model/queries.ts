import { useQuery } from '@tanstack/react-query'
import { instagramApi } from '../api/instagram-api'
import type {
  InstagramCookies,
  InstagramCredentialsStatus,
  InstagramGraphStatus,
  InstagramProfile,
  InstagramStatus,
} from './types'

const STATUS_REFETCH_MS = 5 * 60_000

export const instagramKeys = {
  all: ['instagram'] as const,
  status: () => [...instagramKeys.all, 'status'] as const,
  cookies: () => [...instagramKeys.all, 'cookies'] as const,
  credentials: () => [...instagramKeys.all, 'credentials'] as const,
  graphStatus: () => [...instagramKeys.all, 'graph-status'] as const,
  profile: () => [...instagramKeys.all, 'profile'] as const,
}

// Сервер держит профиль в кэше четверть часа — чаще спрашивать бессмысленно.
const PROFILE_STALE_MS = 5 * 60_000

// Live Instagram session status, polled so a session that lapses while the app
// is open eventually flips the indicator to red.
export function useInstagramStatus() {
  return useQuery<InstagramStatus>({
    queryKey: instagramKeys.status(),
    queryFn: ({ signal }) => instagramApi.status(signal),
    refetchInterval: STATUS_REFETCH_MS,
    staleTime: 60_000,
    retry: 0,
  })
}

// Current cookie values to prefill the update form. Fetched only while the modal
// is open and never cached (gcTime 0), so the session secrets do not linger in
// the query cache after editing.
export function useInstagramCookies(enabled: boolean) {
  return useQuery<InstagramCookies>({
    queryKey: instagramKeys.cookies(),
    queryFn: ({ signal }) => instagramApi.cookies(signal),
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: 0,
  })
}

// Admin-only, like the route behind it: pass `enabled: false` for anyone else so
// the UI never fires a request the backend answers with 403.
export function useInstagramCredentials(enabled: boolean) {
  return useQuery<InstagramCredentialsStatus>({
    queryKey: instagramKeys.credentials(),
    queryFn: ({ signal }) => instagramApi.credentials(signal),
    enabled,
    retry: 0,
  })
}

// Статус официального API. Только для администратора, как и маршрут за ним:
// остальным передаётся `enabled: false`, чтобы не ловить 403.
export function useInstagramGraphStatus(enabled: boolean) {
  return useQuery<InstagramGraphStatus>({
    queryKey: instagramKeys.graphStatus(),
    queryFn: ({ signal }) => instagramApi.graphStatus(signal),
    enabled,
    retry: 0,
  })
}

// Профиль аккаунта компании (никнейм, аватар, подписчики) — шапка «Мониторинга».
export function useInstagramProfile() {
  return useQuery<InstagramProfile>({
    queryKey: instagramKeys.profile(),
    queryFn: ({ signal }) => instagramApi.profile(signal),
    staleTime: PROFILE_STALE_MS,
    retry: 0,
  })
}
