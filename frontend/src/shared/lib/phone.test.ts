import { describe, expect, it } from 'vitest'
import {
  formatKgPhoneInput,
  isValidKgPhone,
  normalizeKgPhone,
} from './phone'

describe('formatKgPhoneInput', () => {
  it('returns empty string for empty input', () => {
    expect(formatKgPhoneInput('')).toBe('')
    expect(formatKgPhoneInput('+')).toBe('')
  })

  it('prefixes +996 and groups digits as they are typed', () => {
    expect(formatKgPhoneInput('5')).toBe('+996 5')
    expect(formatKgPhoneInput('509')).toBe('+996 509')
    expect(formatKgPhoneInput('509311')).toBe('+996 509 311')
    expect(formatKgPhoneInput('509311322')).toBe('+996 509 311 322')
  })

  it('strips an existing 996 country code from pasted input', () => {
    expect(formatKgPhoneInput('996509311322')).toBe('+996 509 311 322')
    expect(formatKgPhoneInput('+996 509 311 322')).toBe('+996 509 311 322')
  })

  it('drops a leading local zero', () => {
    expect(formatKgPhoneInput('0509311322')).toBe('+996 509 311 322')
  })

  it('ignores non-digit characters', () => {
    expect(formatKgPhoneInput('(509) 311-322')).toBe('+996 509 311 322')
  })

  it('caps the national part at nine digits', () => {
    expect(formatKgPhoneInput('5093113221234')).toBe('+996 509 311 322')
  })

  it('produces output that normalizes to a valid canonical number', () => {
    const formatted = formatKgPhoneInput('509311322')
    expect(normalizeKgPhone(formatted)).toBe('+996509311322')
    expect(isValidKgPhone(formatted)).toBe(true)
  })
})
