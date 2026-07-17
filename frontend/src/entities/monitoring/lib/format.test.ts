import { describe, expect, it } from 'vitest'
import { formatCheckedAt, formatCount } from './format'

describe('formatCheckedAt', () => {
  it('renders the instant in Bishkek time (UTC+6) regardless of the host timezone', () => {
    // Midnight UTC → 06:00 in Asia/Bishkek on the same day.
    const formatted = formatCheckedAt('2026-06-18T00:00:00.000Z')
    expect(formatted).toMatch(/18\.06/)
    expect(formatted).toMatch(/06:00/)
  })

  it('rolls over to the next Bishkek day for late-UTC instants', () => {
    // 20:00 UTC → 02:00 next day in Asia/Bishkek.
    const formatted = formatCheckedAt('2026-06-18T20:00:00.000Z')
    expect(formatted).toMatch(/19\.06/)
    expect(formatted).toMatch(/02:00/)
  })
})

describe('formatCount', () => {
  it('groups thousands', () => {
    expect(formatCount(12345).replace(/\D/g, '')).toBe('12345')
  })
})
