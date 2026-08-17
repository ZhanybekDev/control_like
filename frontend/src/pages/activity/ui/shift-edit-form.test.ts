import { describe, expect, it } from 'vitest'
import { partsFromRow, toIso } from './shift-edit-form'

describe('partsFromRow', () => {
  it('«17.08.2026» превращается в значение для input type=date', () => {
    expect(partsFromRow('17.08.2026', '09:12')).toEqual({ date: '2026-08-17', time: '09:12' })
  })

  it('открытая смена приходит без времени ухода', () => {
    expect(partsFromRow('17.08.2026', null)).toEqual({ date: '2026-08-17', time: '' })
  })

  it('неразобранная дата не превращается в мусор вида undefined-08', () => {
    expect(partsFromRow('мусор', '09:12')).toEqual({ date: '', time: '09:12' })
  })
})

describe('toIso', () => {
  it('собирает момент из даты и времени', () => {
    const iso = toIso({ date: '2026-08-17', time: '09:12' })

    expect(iso).not.toBeNull()
    // Момент интерпретируется в поясе браузера, поэтому сверяем не строку, а сам момент.
    expect(new Date(iso as string).getTime()).toBe(new Date('2026-08-17T09:12').getTime())
  })

  it.each([
    [{ date: '', time: '09:12' }],
    [{ date: '2026-08-17', time: '' }],
    [{ date: 'мусор', time: '09:12' }],
  ])('без полного значения возвращает null, а не Invalid Date: %o', (parts) => {
    expect(toIso(parts)).toBeNull()
  })
})

describe('toIso: связка с кнопкой «Сейчас»', () => {
  it('подставленный текущий момент разбирается обратно без потери минут', () => {
    // Кнопка собирает date и time из локального времени; проверяем, что круг замкнут и
    // минуты не съезжают на соседние.
    const now = new Date(2026, 7, 17, 21, 19)
    const pad = (value: number) => String(value).padStart(2, '0')
    const parts = {
      date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    }

    const iso = toIso(parts)

    expect(iso).not.toBeNull()
    const parsed = new Date(iso as string)
    expect(parsed.getHours()).toBe(21)
    expect(parsed.getMinutes()).toBe(19)
    expect(parsed.getDate()).toBe(17)
  })
})
