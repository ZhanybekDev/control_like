import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api'
import {
  isCaseClosedError,
  isCaseOpenError,
  isMapTooManyError,
  isSessionUsedError,
  videoReportAddress,
  videoReportDate,
  videoReportMapUrl,
  videoReportTime,
} from './format'

const conflict = (code: string) => new ApiError('conflict', 409, { statusCode: 409, code })

describe('videoReportAddress', () => {
  it('should_join_region_locality_and_street_with_the_region_label', () => {
    expect(
      videoReportAddress(
        { region: 'Чуйская область', locality: ' Аламедин ', street: 'Ленина 5' },
        (name) => `[${name}]`,
      ),
    ).toBe('[Чуйская область], Аламедин, Ленина 5')
  })

  it('should_skip_empty_parts', () => {
    expect(videoReportAddress({ region: 'Бишкек', locality: '', street: 'Ленина 5' }, (n) => n)).toBe(
      'Бишкек, Ленина 5',
    )
  })
})

describe('videoReportTime and videoReportDate', () => {
  // Время и дата — по Бишкеку, как на кадре, а не по поясу браузера.
  it('should_render_in_bishkek_time', () => {
    expect(videoReportTime('2026-11-18T20:30:00.000Z', 'ru-RU')).toBe('02:30')
    expect(videoReportDate('2026-11-18T20:30:00.000Z')).toBe('19.11.2026')
  })
})

describe('videoReportMapUrl', () => {
  it('should_point_openstreetmap_at_the_coordinates', () => {
    expect(videoReportMapUrl(42.87, 74.59)).toBe(
      'https://www.openstreetmap.org/?mlat=42.87&mlon=74.59#map=17/42.87/74.59',
    )
  })
})

describe('conflict codes', () => {
  it('should_tell_the_video_report_conflicts_apart', () => {
    expect(isCaseClosedError(conflict('CASE_CLOSED'))).toBe(true)
    expect(isCaseClosedError(conflict('SESSION_USED'))).toBe(false)
    expect(isSessionUsedError(conflict('SESSION_USED'))).toBe(true)
    expect(isCaseOpenError(conflict('CASE_OPEN'))).toBe(true)
    expect(isCaseOpenError(new ApiError('gone', 410, null))).toBe(false)
  })
})

describe('isMapTooManyError', () => {
  it('should_recognise_the_map_limit_refusal_by_its_code', () => {
    expect(
      isMapTooManyError(new ApiError('too many', 422, { statusCode: 422, code: 'MAP_TOO_MANY' })),
    ).toBe(true)
    expect(isMapTooManyError(new ApiError('bad', 422, { statusCode: 422 }))).toBe(false)
    expect(isMapTooManyError(new ApiError('x', 409, { code: 'MAP_TOO_MANY' }))).toBe(false)
  })
})
