import { useQuery } from '@tanstack/react-query'
import { instagramApi } from '../api/instagram-api'
import type { InstagramCookies, InstagramStatus } from './types'

const STATUS_REFETCH_MS = 5 * 60_000

export const instagramKeys = {
  all: ['instagram'] as const,
  status: () => [...instagramKeys.all, 'status'] as const,
  cookies: () => [...instagramKeys.all, 'cookies'] as const,
}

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
