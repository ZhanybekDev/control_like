import { describe, expect, it } from 'vitest'
import { i18next, INTL_LOCALES } from '@/shared/i18n'
import { whenLabel } from './content'

// Вторник, 29 сентября 2026, 15:00 по Бишкеку (UTC+6).
const NOW = new Date('2026-09-29T09:00:00Z')
const ru = i18next.getFixedT('ru')
const ky = i18next.getFixedT('ky')

const say = (iso: string, t = ru, locale = INTL_LOCALES.ru) => whenLabel(iso, t, locale, NOW)

describe('whenLabel', () => {
  it('should_say_today_with_the_time_in_bishkek', () => {
    expect(say('2026-09-29T08:05:00Z')).toBe('сегодня, 14:05')
  })

  // Полночь считается по Бишкеку: 23:30 UTC 28-го — уже 29-е.
  it('should_count_days_by_the_bishkek_calendar', () => {
    expect(say('2026-09-28T18:30:00Z')).toBe('сегодня, 00:30')
    expect(say('2026-09-28T17:30:00Z')).toBe('вчера, 23:30')
  })

  it('should_name_the_weekday_within_the_last_week', () => {
    expect(say('2026-09-24T03:12:00Z')).toBe('в четверг, 09:12')
    expect(say('2026-09-23T03:12:00Z')).toBe('в среду, 09:12')
    expect(say('2026-09-22T03:12:00Z')).toBe('неделю назад')
  })

  it('should_say_a_week_ago_until_two_weeks_pass', () => {
    expect(say('2026-09-16T03:12:00Z')).toBe('неделю назад')
    expect(say('2026-09-15T03:12:00Z')).toBe('15 сентября, 09:12')
  })

  it('should_add_the_year_only_for_another_year', () => {
    expect(say('2025-12-31T03:00:00Z')).toBe('31 декабря 2025 г., 09:00')
  })

  it('should_speak_kyrgyz_in_kyrgyz', () => {
    expect(say('2026-09-28T12:00:00Z', ky, INTL_LOCALES.ky)).toBe('кечээ, 18:00')
    expect(say('2026-09-24T03:12:00Z', ky, INTL_LOCALES.ky)).toBe('бейшембиде, 09:12')
  })

  // Часы клиента могут спешить относительно сервера.
  it('should_treat_a_moment_from_the_future_as_today', () => {
    expect(say('2026-09-29T09:01:00Z')).toBe('сегодня, 15:01')
  })
})
