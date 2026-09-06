import { describe, expect, it } from 'vitest'
import {
  formatMonthValue,
  monthNames,
  toMonthValue,
  weekdayNamesShort,
} from './months'

const RU = 'ru-RU'
const KY = 'ky-KG'

describe('monthNames', () => {
  it('двенадцать месяцев по порядку', () => {
    const months = monthNames(RU)
    expect(months).toHaveLength(12)
    expect(months[0]).toBe('Январь')
    expect(months[11]).toBe('Декабрь')
  })

  it('с заглавной буквы: Intl отдаёт русский месяц строчными', () => {
    expect(monthNames(RU).every((name) => name === name.charAt(0).toUpperCase() + name.slice(1)))
      .toBe(true)
  })

  it('на кыргызской локали двенадцать названий и ни одного пустого', () => {
    const months = monthNames(KY)
    expect(months).toHaveLength(12)
    expect(months.filter((name) => name.trim() === '')).toEqual([])
  })
})

describe('weekdayNamesShort', () => {
  it('семь дней, начиная с понедельника', () => {
    const days = weekdayNamesShort(RU)
    expect(days).toHaveLength(7)
    // Календари проекта рисуют неделю с понедельника — порядок обязан совпадать.
    expect(days[0].toLowerCase()).toContain('пн')
    expect(days[6].toLowerCase()).toContain('вс')
  })

  it('кыргызские дни отличаются от русских — иначе перевода нет', () => {
    expect(weekdayNamesShort(KY)).not.toEqual(weekdayNamesShort(RU))
  })
})

describe('formatMonthValue', () => {
  it('человеческая подпись вместо 2026-08', () => {
    expect(formatMonthValue('2026-08', RU)).toBe('Август 2026')
  })

  it('январь и декабрь на границах', () => {
    expect(formatMonthValue('2026-01', RU)).toBe('Январь 2026')
    expect(formatMonthValue('2026-12', RU)).toBe('Декабрь 2026')
  })

  it('неверное значение отдаёт как есть, а не «undefined 2026»', () => {
    expect(formatMonthValue('2026-13', RU)).toBe('2026-13')
    expect(formatMonthValue('мусор', RU)).toBe('мусор')
  })
})

describe('toMonthValue', () => {
  it('дополняет месяц нулём — иначе строки не сравнить и сервер не разберёт', () => {
    expect(toMonthValue(2026, 8)).toBe('2026-08')
    expect(toMonthValue(2026, 12)).toBe('2026-12')
  })

  it('туда и обратно без потерь', () => {
    expect(formatMonthValue(toMonthValue(2026, 3), RU)).toBe('Март 2026')
  })
})
