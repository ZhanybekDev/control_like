export type InstagramStatusKind = 'ok' | 'expired' | 'error'

export interface InstagramStatus {
  status: InstagramStatusKind
  // Present when status === 'ok'.
  username?: string
  // Diagnostic detail for status === 'error', or 'not_configured' for expired.
  message?: string
}

// Editable Instagram session values. Names mirror the backend cookie fields.
export const INSTAGRAM_COOKIE_FIELD_NAMES = [
  'sessionid',
  'csrftoken',
  'ds_user_id',
  'mid',
  'ig_did',
  'datr',
  'rur',
  'dpr',
] as const

export type InstagramCookieField = (typeof INSTAGRAM_COOKIE_FIELD_NAMES)[number]

export type InstagramCookies = Record<InstagramCookieField, string>

// Whether each credential is configured. The values themselves never leave the
// backend, so the UI only ever learns "set" or "not set".
export interface InstagramCredentialsStatus {
  username: string
  hasPassword: boolean
  hasTotp: boolean
}

// Omitted field = leave unchanged; empty string = clear. Never null — the API
// rejects it, so the form must send one of the two.
export interface UpdateInstagramCredentials {
  username?: string
  password?: string
  totpSeed?: string
}
