import { i18next } from '@/shared/i18n'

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

// Состояние подключения официального Instagram API. Сам токен в браузер не
// возвращается никогда — только факт, что он задан, и сведения о нём.
export interface InstagramGraphStatus {
  configured: boolean
  userId: string | null
  username: string | null
  // ISO-время; null — значения нет.
  tokenRefreshedAt: string | null
  // null до первого продления: срок токена из App Dashboard неизвестен.
  tokenExpiresAt: string | null
  lastSyncAt: string | null
  lastError: string | null
  // Последняя неудача продления токена. Отдельно от lastError: ту переписывает
  // каждый опрос, а эта держится до успешного продления или нового токена.
  refreshError: string | null
}

// Профиль аккаунта компании для шапки «Мониторинга». Счётчик `null` —
// Instagram его не отдал, а не ноль. Аватар — отдельным запросом
// `GET /instagram/graph/profile/picture`, когда `hasPicture`.
export interface InstagramProfile {
  configured: boolean
  username: string | null
  name: string | null
  followersCount: number | null
  followsCount: number | null
  mediaCount: number | null
  hasPicture: boolean
  // ISO-время снятия профиля; меняется — аватар перезагружается.
  fetchedAt: string | null
}

// Omitted field = leave unchanged; empty string = clear. Never null — the API
// rejects it, so the form must send one of the two.
export interface UpdateInstagramCredentials {
  username?: string
  password?: string
  totpSeed?: string
}

// Mirrors the backend's LOGIN_STEPS: the checklist the panel renders.
export const LOGIN_STEPS = [
  'credentials',
  'device',
  'encrypt',
  'authenticate',
  'two_factor',
  'harvest',
  'verify',
] as const

export type LoginStep = (typeof LOGIN_STEPS)[number]

// Подписи шагов на языке сайта. Геттеры, а не строки: подпись берётся в момент
// отрисовки, поэтому смена языка не требует пересоздавать таблицу.
export const LOGIN_STEP_LABEL: Readonly<Record<LoginStep, string>> = {
  get credentials() {
    return i18next.t('instagram.loginStep.credentials')
  },
  get device() {
    return i18next.t('instagram.loginStep.device')
  },
  get encrypt() {
    return i18next.t('instagram.loginStep.encrypt')
  },
  get authenticate() {
    return i18next.t('instagram.loginStep.authenticate')
  },
  get two_factor() {
    return i18next.t('instagram.loginStep.twoFactor')
  },
  get harvest() {
    return i18next.t('instagram.loginStep.harvest')
  },
  get verify() {
    return i18next.t('instagram.loginStep.verify')
  },
}

export interface LoginEvent {
  attemptId: string
  step: LoginStep
  state: 'running' | 'done' | 'failed'
  message?: string
  reason?: string
  terminal?: boolean
}
