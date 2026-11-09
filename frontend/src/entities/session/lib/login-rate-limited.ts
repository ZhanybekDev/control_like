import { ApiError } from '@/shared/api'

const TOO_MANY_REQUESTS = 429

// Код тела 429, которым сервер отвечает, когда по номеру исчерпан лимит попыток
// входа (`LoginAttemptLimiter`): ждать 15 минут. Тот же статус без кода — общий
// троттлер запросов, после него ждать минуту.
const LOGIN_RATE_LIMITED = 'LOGIN_RATE_LIMITED'

/** Любой отказ «слишком много запросов» — от лимита входа или общего троттлера. */
export function isTooManyRequestsError(error: unknown): boolean {
  return error instanceof ApiError && error.status === TOO_MANY_REQUESTS
}

/** Отказ именно лимита попыток входа по номеру. */
export function isLoginRateLimitedError(error: unknown): boolean {
  if (!isTooManyRequestsError(error)) return false
  const body = (error as ApiError).body
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    (body as { code: unknown }).code === LOGIN_RATE_LIMITED
  )
}
