import { describe, expect, it } from 'vitest'
import { addDays, addMonths, contractEndAfterMonths } from './contract-dates'

describe('addMonths', () => {
  it('прибавляет месяцы внутри года', () => {
    expect(addMonths('2026-06-01', 3)).toBe('2026-09-01')
  })

  it('переходит через новый год', () => {
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15')
  })

  it('зажимает день по последнему числу короткого месяца', () => {
    // Без зажима это было бы «31 февраля», а Date молча отдал бы 3 марта.
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
  })

  it('не трогает дату при нуле месяцев', () => {
    expect(addMonths('2026-08-17', 0)).toBe('2026-08-17')
  })
})

describe('addDays', () => {
  it('переходит через границу месяца', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01')
    expect(addDays('2026-09-01', -1)).toBe('2026-08-31')
  })

  it('переходит через 29 февраля високосного года', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })
})

describe('contractEndAfterMonths', () => {
  it('трёхмесячный контракт с первого числа кончается последним числом', () => {
    expect(contractEndAfterMonths('2026-06-01', 3)).toBe('2026-08-31')
    expect(contractEndAfterMonths('2026-09-01', 3)).toBe('2026-11-30')
  })

  it('оставляет следующий день свободным под продление', () => {
    const end = contractEndAfterMonths('2026-06-01', 3)
    expect(addDays(end, 1)).toBe('2026-09-01')
  })

  it('считает от середины месяца', () => {
    expect(contractEndAfterMonths('2026-03-15', 3)).toBe('2026-06-14')
    expect(contractEndAfterMonths('2026-03-15', 6)).toBe('2026-09-14')
    expect(contractEndAfterMonths('2026-03-15', 9)).toBe('2026-12-14')
  })
})
