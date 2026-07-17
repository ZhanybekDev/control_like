import { ApiError } from '@/shared/api'

// Mirrors the backend marker on the 401 thrown when Instagram rejects the
// session (see InstagramService). Lets any feature tell an expired session apart
// from an unrelated 401.
export const INSTAGRAM_SESSION_EXPIRED_CODE = 'INSTAGRAM_SESSION_EXPIRED'

export function isInstagramSessionExpired(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    typeof error.body === 'object' &&
    error.body !== null &&
    (error.body as { code?: unknown }).code === INSTAGRAM_SESSION_EXPIRED_CODE
  )
}
