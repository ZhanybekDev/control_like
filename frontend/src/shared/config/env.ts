function readEnv(key: string, fallback?: string): string {
  const value = import.meta.env[key]
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim()
  }
  if (fallback !== undefined) return fallback
  throw new Error(
    `Missing required env var "${key}". Check frontend/.env (see .env.example).`,
  )
}

export const ENV = {
  apiBaseUrl: readEnv('VITE_API_BASE_URL', '/api').replace(/\/+$/, ''),
} as const

export type Env = typeof ENV
