import { describe, expect, it } from 'vitest'
import {
  caretAfterDigits,
  digitsBeforeCaret,
  formatPinInput,
  isValidPin,
  parsePin,
  birthDateFromPin,
  pinProblemMessage,
  normalizePin,
} from './pin'

describe('formatPinInput', () => {
  // Группы повторяют смысл ПИНа: ведущая цифра, день, месяц, год, номер.
  // Прежняя разбивка по четыре резала год пополам, и сверить ПИН с паспортом
  // глазами было нельзя.
  it('should_group_digits_by_what_they_mean', () => {
    expect(formatPinInput('10101199100123')).toBe('1 01 01 1991 00123')
    expect(formatPinInput('20910200300383')).toBe('2 09 10 2003 00383')
  })

  // Раньше поле принимало сколько угодно и ругалось после ввода.
  it('should_never_grow_past_fourteen_digits', () => {
    expect(formatPinInput('123123112312312312312312')).toBe('1 23 12 3112 31231')
    expect(normalizePin(formatPinInput('9'.repeat(40)))).toHaveLength(14)
  })

  it('should_drop_anything_that_is_not_a_digit', () => {
    expect(formatPinInput('1a01-01 19/91 00123')).toBe('1 01 01 1991 00123')
  })

  it('should_grow_group_by_group_as_it_is_typed', () => {
    expect(formatPinInput('1')).toBe('1')
    expect(formatPinInput('101')).toBe('1 01')
    expect(formatPinInput('10101')).toBe('1 01 01')
    expect(formatPinInput('101011991')).toBe('1 01 01 1991')
  })

  it('should_stay_empty_for_an_empty_field', () => {
    expect(formatPinInput('')).toBe('')
    expect(formatPinInput('---')).toBe('')
  })

  // Формат — только для показа: на сервер ПИН уходит цифрами.
  it('should_still_validate_after_formatting', () => {
    expect(isValidPin(formatPinInput('20910200300383'))).toBe(true)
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

  // Именно этот путь проходит поле на каждый ввод. Якорь — число цифр перед
  // кареткой, а не смещение в символах, поэтому смена группировки его не рушит:
  // каретка остаётся на той же цифре, хотя пробелы разъехались.
  it('should_survive_a_round_trip_through_the_formatter', () => {
    const typed = '12934 5678 9012 34'
    const digits = digitsBeforeCaret(typed, 3)
    const formatted = formatPinInput(typed)
    expect(formatted).toBe('1 29 34 5678 90123')
    // Три цифры позади — каретка сразу после «1 29».
    expect(caretAfterDigits(formatted, digits)).toBe(4)
  })
})

describe('parsePin', () => {
  // Фиксированное «сегодня»: иначе тест про будущую дату протухнет.
  const today = new Date('2026-08-14T10:00:00Z')

  it('should_read_the_birth_date_out_of_the_pin', () => {
    expect(parsePin('20910200300383', today)).toEqual({
      ok: true,
      birthDate: '2003-10-09',
    })
  })

  it('should_accept_the_pin_as_it_is_typed_with_spaces', () => {
    expect(birthDateFromPin('2091 0200 3003 83', today)).toBe('2003-10-09')
  })

  it('should_accept_both_leading_digits', () => {
    expect(birthDateFromPin('11506199000001', today)).toBe('1990-06-15')
    expect(birthDateFromPin('21506199000001', today)).toBe('1990-06-15')
  })

  it.each([
    ['2091020030038', 'format', 'тринадцать цифр'],
    ['', 'format', 'пусто'],
    ['30910200300383', 'leading-digit', 'первая цифра не 1 и не 2'],
    ['09102003003831', 'leading-digit', 'первая цифра ноль'],
    ['13202200300383', 'birth-date', 'тридцать второе число'],
    ['10913200300383', 'birth-date', 'тринадцатый месяц'],
    ['12902200300383', 'birth-date', '29 февраля в невисокосный год'],
    ['13104200300383', 'birth-date', '31 апреля'],
    ['10910189900383', 'birth-date', 'год раньше 1900'],
    ['10910209900383', 'birth-date', 'дата в будущем'],
  ])('should_reject_%s_as_%s_(%s)', (value, problem) => {
    expect(parsePin(value, today)).toEqual({ ok: false, problem })
  })

  it('should_accept_29_february_in_a_leap_year', () => {
    expect(birthDateFromPin('12902200000001', today)).toBe('2000-02-29')
  })

  it('should_explain_every_problem_in_russian', () => {
    expect(pinProblemMessage('format')).toBe('ПИН — ровно 14 цифр.')
    expect(pinProblemMessage('leading-digit')).toBe('ПИН начинается с 1 или 2.')
    expect(pinProblemMessage('birth-date')).toContain('ДДММГГГГ')
  })

  it('should_return_null_from_birthDateFromPin_for_a_broken_pin', () => {
    expect(birthDateFromPin('30910200300383', today)).toBeNull()
  })
})
