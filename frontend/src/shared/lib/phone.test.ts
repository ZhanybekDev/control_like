import { describe, expect, it } from 'vitest'
import {
  formatKgPhoneInput,
  formatKgPhoneNational,
  isValidKgPhone,
  kgPhoneFormValue,
  normalizeKgPhone,
} from './phone'

describe('formatKgPhoneInput', () => {
  it('returns empty string for empty input', () => {
    expect(formatKgPhoneInput('')).toBe('')
    expect(formatKgPhoneInput('+')).toBe('')
    expect(formatKgPhoneInput('+996')).toBe('')
  })

  // Разделитель появляется только перед следующей цифрой: иначе Backspace
  // стирал бы скобку, маска возвращала бы её, и цифру было бы не удалить.
  it('masks digits as (XXX) XX-XX-XX while they are typed', () => {
    expect(formatKgPhoneInput('5')).toBe('+996 (5')
    expect(formatKgPhoneInput('509')).toBe('+996 (509')
    expect(formatKgPhoneInput('5093')).toBe('+996 (509) 3')
    expect(formatKgPhoneInput('50931')).toBe('+996 (509) 31')
    expect(formatKgPhoneInput('509311')).toBe('+996 (509) 31-1')
    expect(formatKgPhoneInput('5093113')).toBe('+996 (509) 31-13')
    expect(formatKgPhoneInput('50931132')).toBe('+996 (509) 31-13-2')
    expect(formatKgPhoneInput('509311322')).toBe('+996 (509) 31-13-22')
  })

  it('strips the country code from a pasted number of twelve digits', () => {
    expect(formatKgPhoneInput('996509311322')).toBe('+996 (509) 31-13-22')
    expect(formatKgPhoneInput('+996509311322')).toBe('+996 (509) 31-13-22')
  })

  it('strips the international 00 prefix before the country code', () => {
    expect(formatKgPhoneInput('00996509311322')).toBe('+996 (509) 31-13-22')
  })

  it('drops the leading local zero', () => {
    expect(formatKgPhoneInput('0509311322')).toBe('+996 (509) 31-13-22')
    expect(formatKgPhoneInput('0')).toBe('')
    expect(formatKgPhoneInput('050')).toBe('+996 (50')
  })

  // Так выглядит поле на десятой цифре номера, набранного посимвольно с кодом
  // страны: «996» оказалось кодом страны, а не оператором.
  it('treats 996 as the country code once a tenth digit is appended', () => {
    expect(formatKgPhoneInput('996509311')).toBe('+996 (996) 50-93-11')
    expect(formatKgPhoneInput('(996) 50-93-113')).toBe('+996 (509) 31-13')
  })

  it('keeps an operator code 996 while the number has nine digits', () => {
    expect(formatKgPhoneInput('996123456')).toBe('+996 (996) 12-34-56')
  })

  // Обрезка до девяти превратила бы лишнюю цифру в чужой валидный номер.
  it('makes a tenth digit after operator 996 a visibly incomplete number', () => {
    const formatted = formatKgPhoneInput('(996) 12-34-567')
    expect(formatted).toBe('+996 (123) 45-67')
    expect(isValidKgPhone(formatted ?? '')).toBe(false)
  })

  it('refuses more digits than a number has instead of cutting them', () => {
    expect(formatKgPhoneInput('5093113221')).toBeNull()
    expect(formatKgPhoneInput('+996 5093113221')).toBeNull()
  })

  describe('edit in the middle of the number', () => {
    it('refuses a digit that would push the number past nine digits', () => {
      expect(formatKgPhoneInput('(9967) 12-34-56', { at: 'middle' })).toBeNull()
    })

    it('strips nothing — not the 996 code, not a zero that became first', () => {
      expect(formatKgPhoneInput('(99) 61-23-45', { at: 'middle' })).toBe('+996 (996) 12-34-5')
      expect(formatKgPhoneInput('(09) 31-13-22', { at: 'middle' })).toBe('+996 (093) 11-32-2')
    })
  })

  // Ноль, который остался первым после правки середины, уже стоит в поле:
  // правка конца не должна его срезать и сдвигать номер влево.
  describe('edit at the end of a number that starts with a zero', () => {
    const previous = '(093) 11-32-2'

    it('keeps the zero when the last digit is deleted', () => {
      expect(formatKgPhoneInput('(093) 11-32-', { at: 'end', previous })).toBe(
        '+996 (093) 11-32',
      )
    })

    it('keeps the zero when a digit is appended', () => {
      expect(formatKgPhoneInput('(093) 11-32-27', { at: 'end', previous })).toBe(
        '+996 (093) 11-32-27',
      )
    })

    it('refuses a tenth digit instead of dropping the zero', () => {
      expect(
        formatKgPhoneInput('(093) 11-32-275', { at: 'end', previous: '(093) 11-32-27' }),
      ).toBeNull()
    })

    it('still drops the local zero of a number pasted over the whole field', () => {
      expect(formatKgPhoneInput('0509311322', { at: 'end', previous })).toBe(
        '+996 (509) 31-13-22',
      )
    })
  })

  // Нули, которые открылись после среза кода страны, первыми в поле не стояли.
  it('drops a zero revealed by stripping the country code', () => {
    expect(
      formatKgPhoneInput('(996) 05-09-311', { at: 'end', previous: '(996) 05-09-31' }),
    ).toBe('+996 (509) 31-1')
  })

  it('ignores non-digit characters', () => {
    expect(formatKgPhoneInput('(509) 311-322')).toBe('+996 (509) 31-13-22')
  })

  // Черновики анкеты CV сохранены в прежнем виде.
  it('rewrites a draft saved in the old +996 XXX XXX XXX form', () => {
    expect(formatKgPhoneInput('+996 509 311 322')).toBe('+996 (509) 31-13-22')
  })

  // Значение формы прогоняется через маску повторно — недонабранное не ломается.
  it('is stable for its own partial output', () => {
    expect(formatKgPhoneInput('+996 (50')).toBe('+996 (50')
    expect(formatKgPhoneInput('+996 (509) 31-1')).toBe('+996 (509) 31-1')
  })

  // Значение формы с нулём, оставшимся после правки середины, показывается как
  // есть: иначе поле и значение разошлись бы.
  it('does not strip a zero from its own output', () => {
    expect(formatKgPhoneInput('+996 (093) 11-32-2')).toBe('+996 (093) 11-32-2')
  })

  it('produces output that normalizes to a valid canonical number', () => {
    const formatted = formatKgPhoneInput('509311322') ?? ''
    expect(normalizeKgPhone(formatted)).toBe('+996509311322')
    expect(isValidKgPhone(formatted)).toBe(true)
  })
})

describe('formatKgPhoneNational', () => {
  it('shows the mask without the country code', () => {
    expect(formatKgPhoneNational('+996509311322')).toBe('(509) 31-13-22')
    expect(formatKgPhoneNational('+996 (509) 31')).toBe('(509) 31')
    expect(formatKgPhoneNational('')).toBe('')
  })

  // Бывает только в старом черновике анкеты: обрезанный номер выглядел бы верным.
  it('shows an over-long value as an empty field', () => {
    expect(formatKgPhoneNational('5093113221')).toBe('')
  })
})

describe('kgPhoneFormValue', () => {
  it('masks a canonical stored number', () => {
    expect(kgPhoneFormValue('+996509311322')).toBe('+996 (509) 31-13-22')
  })

  it.each([['+79161234567'], ['0555123456'], ['996509311322'], ['']])(
    'does not guess a non-canonical stored number %s',
    (stored) => {
      expect(kgPhoneFormValue(stored)).toBeNull()
    },
  )
})
