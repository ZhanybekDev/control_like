import { ApiError } from './client'

const CONFLICT = 409

/**
 * Машиночитаемая причина `code` из тела отказа 409, иначе `null`.
 *
 * Сервер различает конфликты кодом (`PHONE_TAKEN`, `LOGIN_TAKEN`, …), чтобы
 * интерфейс показал свой текст на языке пользователя, а не серверную строку.
 * Другая ошибка, 409 без кода или с нестроковым кодом — `null`.
 */
export function conflictCode(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== CONFLICT) return null
  const body = error.body
  if (typeof body !== 'object' || body === null || !('code' in body)) return null
  const code = (body as { code: unknown }).code
  return typeof code === 'string' ? code : null
}

/** Отказ 409 именно с этим `code`; 409 без кода или с другим — это другой конфликт. */
export function hasConflictCode(error: unknown, code: string): boolean {
  return conflictCode(error) === code
}
