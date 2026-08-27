import { describe, expect, it } from 'vitest'
import {
  formatCheckedAt,
  formatCommentsOutcome,
  formatCount,
} from './format'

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

describe('formatCommentsOutcome', () => {
  // Две причины «никому не написали» лечатся по-разному: отписку админ снимает
  // галочкой в ролях, отсутствие чата — просьбой открыть бота.
  it('называет отписку отпиской, а не отсутствием чата с ботом', () => {
    expect(
      formatCommentsOutcome({ status: 'nobody-subscribed', nonCommenters: 3 }),
    ).toContain('отписаны')
  })

  it('про отсутствие чата с ботом говорит отдельно', () => {
    expect(
      formatCommentsOutcome({ status: 'nobody-reachable', nonCommenters: 2 }),
    ).toContain('чата с ботом')
  })
})
