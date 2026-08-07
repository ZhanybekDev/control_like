import { describe, expect, it } from 'vitest'
import { formatPinInput, isValidPin, normalizePin } from './pin'

describe('formatPinInput', () => {
  it('should_group_digits_the_way_the_placeholder_promises', () => {
    expect(formatPinInput('12345678901234')).toBe('1234 5678 9012 34')
  })

  // Раньше поле принимало сколько угодно и ругалось после ввода.
  it('should_never_grow_past_fourteen_digits', () => {
    expect(formatPinInput('123123112312312312312312')).toBe('1231 2311 2312 31')
    expect(normalizePin(formatPinInput('9'.repeat(40)))).toHaveLength(14)
  })

  it('should_drop_anything_that_is_not_a_digit', () => {
    expect(formatPinInput('12a34-56 78/9012 34')).toBe('1234 5678 9012 34')
  })

  it('should_grow_group_by_group_as_it_is_typed', () => {
    expect(formatPinInput('1')).toBe('1')
    expect(formatPinInput('12345')).toBe('1234 5')
    expect(formatPinInput('123456789')).toBe('1234 5678 9')
  })

  it('should_stay_empty_for_an_empty_field', () => {
    expect(formatPinInput('')).toBe('')
    expect(formatPinInput('---')).toBe('')
  })

  // Формат — только для показа: на сервер ПИН уходит цифрами.
  it('should_still_validate_after_formatting', () => {
    expect(isValidPin(formatPinInput('12345678901234'))).toBe(true)
    expect(isValidPin(formatPinInput('123'))).toBe(false)
  })
})
