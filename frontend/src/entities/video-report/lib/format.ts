import { hasConflictCode, rejectionCode } from '@/shared/api'
import { APP_TIME_ZONE } from '@/shared/lib'
import { VIDEO_REPORT_CONFLICT, VIDEO_REPORT_MAP_TOO_MANY } from '../model/constants'
import type { VideoReportAddress } from '../model/types'

// Числовая дата — дд.мм.гггг на обоих языках: для ky-KG браузеры выдают
// разный, местами путаный порядок.
const NUMERIC_DATE_LOCALE = 'ru-RU'

const OSM_ZOOM = 17

const UNPROCESSABLE = 422

/** «Чуйская область, Аламедин, Ленина 5» — область на языке сайта. */
export function videoReportAddress(
  address: VideoReportAddress,
  regionLabel: (name: string) => string,
): string {
  return [regionLabel(address.region), address.locality, address.street]
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(', ')
}

/** Время по Бишкеку — то же, что впечатано в кадр. */
export function videoReportTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: APP_TIME_ZONE,
  })
}

/** Дата момента по Бишкеку, дд.мм.гггг. */
export function videoReportDate(iso: string): string {
  return new Date(iso).toLocaleDateString(NUMERIC_DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: APP_TIME_ZONE,
  })
}

/** Точка выезда на карте OpenStreetMap. */
export function videoReportMapUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=${OSM_ZOOM}/${latitude}/${longitude}`
}

export const isCaseClosedError = (error: unknown): boolean =>
  hasConflictCode(error, VIDEO_REPORT_CONFLICT.caseClosed)

export const isSessionUsedError = (error: unknown): boolean =>
  hasConflictCode(error, VIDEO_REPORT_CONFLICT.sessionUsed)

export const isCaseOpenError = (error: unknown): boolean =>
  hasConflictCode(error, VIDEO_REPORT_CONFLICT.caseOpen)

/** Выездов за день больше, чем карта берёт одним ответом. */
export const isMapTooManyError = (error: unknown): boolean =>
  rejectionCode(error, UNPROCESSABLE) === VIDEO_REPORT_MAP_TOO_MANY
