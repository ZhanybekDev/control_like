import { describe, expect, it } from 'vitest'
import { caretAfterDigits, digitsBeforeCaret } from './masked-input'
import { formatKgPhoneNational } from './phone'

// Якорь каретки — не смещение в символах, а число цифр перед ней: скобки и
// дефисы маски сдвигаются, цифры остаются на месте.
describe('caret helpers', () => {
  it('should_count_only_digits_in_front_of_the_caret', () => {
    expect(digitsBeforeCaret('(509) 31-13', 0)).toBe(0)
    expect(digitsBeforeCaret('(509) 31-13', 3)).toBe(2)
    // Каретка сразу после «) » — цифр всё ещё три.
    expect(digitsBeforeCaret('(509) 31-13', 6)).toBe(3)
    expect(digitsBeforeCaret('(509) 31-13', 11)).toBe(7)
  })

  it('should_put_the_caret_after_the_nth_digit', () => {
    expect(caretAfterDigits('(509) 31-13', 0)).toBe(0)
    expect(caretAfterDigits('(509) 31-13', 1)).toBe(2)
    // Третья цифра — перед скобкой, каретка встаёт до неё.
    expect(caretAfterDigits('(509) 31-13', 3)).toBe(4)
    expect(caretAfterDigits('(509) 31-13', 4)).toBe(7)
  })

  it('should_clamp_to_the_end_when_the_digits_ran_out', () => {
    expect(caretAfterDigits('(509', 99)).toBe(4)
    expect(caretAfterDigits('', 3)).toBe(0)
  })

  // Именно этот путь проходит поле телефона на каждый ввод: в середину номера
  // вставили цифру, маска перестроилась, а каретка осталась за вставленной.
  it('should_survive_a_round_trip_through_the_formatter', () => {
    const typed = '(5079) 31-13-2'
    const digits = digitsBeforeCaret(typed, 4)
    const formatted = formatKgPhoneNational(typed)
    expect(formatted).toBe('(507) 93-11-32')
    // Три цифры позади — каретка сразу после «(507».
    expect(digits).toBe(3)
    expect(caretAfterDigits(formatted, digits)).toBe(4)
  })
})
