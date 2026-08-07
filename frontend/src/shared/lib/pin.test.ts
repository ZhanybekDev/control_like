import { describe, expect, it } from 'vitest'
import {
  caretAfterDigits,
  digitsBeforeCaret,
  formatPinInput,
  isValidPin,
  normalizePin,
} from './pin'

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

// Якорь каретки — не смещение в символах, а число цифр перед ней: пробелы
// маски сдвигаются, цифры остаются на месте.
describe('caret helpers', () => {
  it('should_count_only_digits_in_front_of_the_caret', () => {
    expect(digitsBeforeCaret('1234 5678', 0)).toBe(0)
    expect(digitsBeforeCaret('1234 5678', 2)).toBe(2)
    // Каретка сразу после пробела — цифр всё ещё четыре.
    expect(digitsBeforeCaret('1234 5678', 5)).toBe(4)
    expect(digitsBeforeCaret('1234 5678', 9)).toBe(8)
  })

  it('should_put_the_caret_after_the_nth_digit', () => {
    expect(caretAfterDigits('1234 5678', 0)).toBe(0)
    expect(caretAfterDigits('1234 5678', 2)).toBe(2)
    // Четвёртая цифра — перед пробелом, каретка встаёт до него.
    expect(caretAfterDigits('1234 5678', 4)).toBe(4)
    expect(caretAfterDigits('1234 5678', 5)).toBe(6)
  })

  it('should_clamp_to_the_end_when_the_digits_ran_out', () => {
    expect(caretAfterDigits('1234', 99)).toBe(4)
    expect(caretAfterDigits('', 3)).toBe(0)
  })

  // Именно этот путь проходит поле на каждый ввод.
  it('should_survive_a_round_trip_through_the_formatter', () => {
    const typed = '12934 5678 9012 34'
    const digits = digitsBeforeCaret(typed, 3)
    const formatted = formatPinInput(typed)
    expect(formatted).toBe('1293 4567 8901 23')
    expect(caretAfterDigits(formatted, digits)).toBe(3)
  })
})
