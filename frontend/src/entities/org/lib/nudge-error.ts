import { ApiError } from '@/shared/api'

/**
 * Разбор отказов «Оповестить».
 *
 * Три причины, и чинятся они по-разному: рано (429) — подождать, нет Telegram
 * (422) — попросить человека нажать /start у бота, не по рангу (403) — идти
 * к тому, кто выше. Свести их к одному «не получилось» значило бы оставить
 * директора гадать.
 */

export interface NudgeTooEarly {
  retryAfterSeconds: number
  nextAllowedAt: string
}

const bodyOf = (error: unknown): Record<string, unknown> | null =>
  error instanceof ApiError &&
  typeof error.body === 'object' &&
  error.body !== null
    ? (error.body as Record<string, unknown>)
    : null

/** Пауза ещё не вышла. Возвращает, сколько ждать, или `null` — это другой отказ. */
export function nudgeTooEarly(error: unknown): NudgeTooEarly | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null
  const body = bodyOf(error)
  const seconds = body?.retryAfterSeconds
  const nextAllowedAt = body?.nextAllowedAt
  if (typeof seconds !== 'number' || typeof nextAllowedAt !== 'string') {
    // Сервер ответил 429, но без подробностей — это всё ещё «рано», и молчать
    // об этом нельзя. Минута как безопасная оценка: кнопка оживёт чуть позже,
    // чем могла бы, но не раньше, чем сервер снова примет запрос.
    return { retryAfterSeconds: 60, nextAllowedAt: new Date().toISOString() }
  }
  return { retryAfterSeconds: seconds, nextAllowedAt }
}

/** У получателя не привязан Telegram — доставлять сообщение некуда. */
export function nudgeHasNoTelegram(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422
}

/** Отправитель не стоит выше получателя в иерархии. */
export function nudgeForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403
}

/**
 * Правка структуры упёрлась в её состояние: круг в иерархии, должность с таким
 * названием уже есть, на удаляемой кто-то стоит. Сервер объясняет словами в
 * `message`; здесь только распознаётся, что это отказ по существу, а не сбой.
 */
export function hierarchyConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409
}
