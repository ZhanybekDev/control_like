import { describe, expect, it } from 'vitest'
import {
  daysInMonth,
  formatDateInput,
  parseDateInput,
  leadingBlanks,
  monthTitle,
  nowTimeValue,
  toDateValue,
  toDisplayDate,
  todayValue,
} from './dates'

describe('toDisplayDate', () => {
  it('переворачивает в человеческий вид', () => {
    expect(toDisplayDate('2026-08-17')).toBe('17.08.2026')
  })

  it('непонятное значение отдаёт как есть, а не «undefined.undefined»', () => {
    expect(toDisplayDate('мусор')).toBe('мусор')
    expect(toDisplayDate('')).toBe('')
  })
})

describe('toDateValue', () => {
  it('дополняет нулями — иначе строки не сравнить и сервер не разберёт', () => {
    expect(toDateValue(2026, 8, 7)).toBe('2026-08-07')
    expect(toDateValue(2026, 12, 31)).toBe('2026-12-31')
  })
})

describe('daysInMonth', () => {
  it.each([
    [2026, 1, 31],
    [2026, 2, 28],
    [2024, 2, 29],
    [2026, 4, 30],
    [2026, 12, 31],
  ])('%s-%s → %s дней', (year, month, expected) => {
    expect(daysInMonth(year, month)).toBe(expected)
  })
})

describe('leadingBlanks', () => {
  it('неделя начинается с понедельника', () => {
    // 1 августа 2026 — суббота, значит перед ней пять пустых клеток.
    expect(leadingBlanks(2026, 8)).toBe(5)
  })

  it('месяц, начинающийся с понедельника, идёт без отступа', () => {
    // 1 июня 2026 — понедельник.
    expect(leadingBlanks(2026, 6)).toBe(0)
  })

  it('воскресенье даёт шесть клеток, а не ноль', () => {
    // getDay() считает с воскресенья: без сдвига месяц уехал бы на день.
    expect(leadingBlanks(2026, 11)).toBe(6)
  })
})

describe('monthTitle', () => {
  it('месяц и год словами', () => {
    expect(monthTitle(2026, 8)).toBe('Август 2026')
  })
})

describe('todayValue / nowTimeValue', () => {
  it('берут местное время, а не UTC', () => {
    // 00:30 по местному времени в UTC — ещё предыдущий день; дата не должна съезжать.
    const moment = new Date(2026, 7, 17, 0, 30)

    expect(todayValue(moment)).toBe('2026-08-17')
    expect(nowTimeValue(moment)).toBe('00:30')
  })
})

describe('formatDateInput', () => {
  it('расставляет точки по мере набора цифр', () => {
    expect(formatDateInput('1')).toBe('1')
    expect(formatDateInput('17')).toBe('17')
    expect(formatDateInput('1708')).toBe('17.08')
    expect(formatDateInput('17082026')).toBe('17.08.2026')
  })

  it('игнорирует всё, кроме цифр, и не пускает лишние', () => {
    expect(formatDateInput('17.08.2026')).toBe('17.08.2026')
    expect(formatDateInput('17-08-2026abc')).toBe('17.08.2026')
    expect(formatDateInput('170820261234')).toBe('17.08.2026')
  })

  it('пустой ввод остаётся пустым', () => {
    expect(formatDateInput('')).toBe('')
    expect(formatDateInput('...')).toBe('')
  })
})

describe('parseDateInput', () => {
  it('полную дату превращает в значение для сервера', () => {
    expect(parseDateInput('17.08.2026')).toBe('2026-08-17')
    expect(parseDateInput('01.01.1990')).toBe('1990-01-01')
  })

  it('неполная дата — null, а не догадка', () => {
    expect(parseDateInput('17.08')).toBeNull()
    expect(parseDateInput('')).toBeNull()
  })

  it('несуществующая дата — null', () => {
    // Иначе в базу уехало бы 31 февраля, и объяснить это потом будет некому.
    expect(parseDateInput('31.02.2026')).toBeNull()
    expect(parseDateInput('30.02.2024')).toBeNull()
    expect(parseDateInput('17.13.2026')).toBeNull()
    expect(parseDateInput('00.08.2026')).toBeNull()
  })

  it('29 февраля в високосный год существует', () => {
    expect(parseDateInput('29.02.2024')).toBe('2024-02-29')
  })
})
