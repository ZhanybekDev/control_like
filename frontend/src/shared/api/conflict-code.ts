import { ApiError } from './client'

const CONFLICT = 409

/**
 * Машиночитаемая причина `code` из тела отказа с этим статусом, иначе `null`.
 *
 * Сервер различает отказы кодом (`PHONE_TAKEN`, `MAP_TOO_MANY`, …), чтобы
 * интерфейс показал свой текст на языке пользователя, а не серверную строку.
 * Другая ошибка, другой статус, отказ без кода или с нестроковым кодом — `null`.
 */
export function rejectionCode(error: unknown, status: number): string | null {
  if (!(error instanceof ApiError) || error.status !== status) return null
  const body = error.body
  if (typeof body !== 'object' || body === null || !('code' in body)) return null
  const code = (body as { code: unknown }).code
  return typeof code === 'string' ? code : null
}

/** Причина `code` отказа 409, иначе `null`. */
export function conflictCode(error: unknown): string | null {
  return rejectionCode(error, CONFLICT)
}

/** Отказ 409 именно с этим `code`; 409 без кода или с другим — это другой конфликт. */
export function hasConflictCode(error: unknown, code: string): boolean {
  return conflictCode(error) === code
}
