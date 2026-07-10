import { describe, it, expect } from 'vitest'
import { isValidTelegramUsername, normalizeTelegramUsername } from './telegram'

describe('telegram username', () => {
  it('normalizes @ prefix and case', () => {
    expect(normalizeTelegramUsername('  @Ivan_Petrov ')).toBe('ivan_petrov')
  })

  it('validates length and charset', () => {
    expect(isValidTelegramUsername('ivan_petrov')).toBe(true)
    expect(isValidTelegramUsername('@ivan_petrov')).toBe(true)
    expect(isValidTelegramUsername('abcd')).toBe(false)
    expect(isValidTelegramUsername('bad-name')).toBe(false)
  })
})
