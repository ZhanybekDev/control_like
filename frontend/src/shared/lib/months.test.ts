import { describe, expect, it } from 'vitest'
import { MONTHS_NOMINATIVE, formatMonthValue, toMonthValue } from './months'

describe('MONTHS_NOMINATIVE', () => {
  it('двенадцать месяцев по порядку', () => {
    expect(MONTHS_NOMINATIVE).toHaveLength(12)
    expect(MONTHS_NOMINATIVE[0]).toBe('Январь')
    expect(MONTHS_NOMINATIVE[11]).toBe('Декабрь')
  })
})

describe('formatMonthValue', () => {
  it('человеческая подпись вместо 2026-08', () => {
    expect(formatMonthValue('2026-08')).toBe('Август 2026')
  })

  it('январь и декабрь на границах', () => {
    expect(formatMonthValue('2026-01')).toBe('Январь 2026')
    expect(formatMonthValue('2026-12')).toBe('Декабрь 2026')
  })

  it('неверное значение отдаёт как есть, а не «undefined 2026»', () => {
    expect(formatMonthValue('2026-13')).toBe('2026-13')
    expect(formatMonthValue('мусор')).toBe('мусор')
  })
})

describe('toMonthValue', () => {
  it('дополняет месяц нулём — иначе строки не сравнить и сервер не разберёт', () => {
    expect(toMonthValue(2026, 8)).toBe('2026-08')
    expect(toMonthValue(2026, 12)).toBe('2026-12')
  })

  it('туда и обратно без потерь', () => {
    expect(formatMonthValue(toMonthValue(2026, 3))).toBe('Март 2026')
  })
})
