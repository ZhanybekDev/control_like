import type { TFunction } from 'i18next'
import { ApiError, extractErrorMessage } from './client'

const SERVER_ERROR = 500

/**
 * Что показать человеку вместо несостоявшегося запроса.
 *
 * Отказ, объяснённый сервером («опишите день хотя бы в 30 символах»), — как
 * есть. Ответа не было (обрыв связи, истёк срок ожидания) или сервер упал —
 * своими словами на языке интерфейса: «Failed to fetch» и «Request failed with
 * status 502» человеку ничего не говорят, а кыргызскому интерфейсу — ещё и не
 * на том языке.
 */
export function requestFailureText(error: unknown, t: TFunction): string {
  if (!(error instanceof ApiError)) return t('common.noAnswer')
  if (error.status >= SERVER_ERROR) return t('common.serverSilent')
  return (
    extractErrorMessage(error.body) ??
    t('common.requestFailed', { status: error.status })
  )
}
