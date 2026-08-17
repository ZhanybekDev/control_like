import { describe, expect, it } from 'vitest'
import {
  CONTRACT_STATUS_CLASSES,
  CONTRACT_STATUS_LABELS,
  remainingLabel,
} from './contract-status'

describe('CONTRACT_STATUS_LABELS', () => {
  it('называет каждое состояние по-русски', () => {
    expect(CONTRACT_STATUS_LABELS).toEqual({
      upcoming: 'Не начался',
      active: 'Действует',
      expiring: 'Истекает',
      expired: 'Просрочен',
      terminated: 'Расторгнут',
    })
  })

  it('красным помечен только просроченный', () => {
    // Если подсветить красным и «истекает», глаз перестанет отличать «решить в
    // этом месяце» от «человек уже работает без договора».
    const red = Object.entries(CONTRACT_STATUS_CLASSES)
      .filter(([, classes]) => classes.includes('destructive'))
      .map(([status]) => status)

    expect(red).toEqual(['expired'])
  })
})

describe('remainingLabel', () => {
  it('склоняет остаток дней', () => {
    expect(remainingLabel('active', 41)).toBe('41 день')
    expect(remainingLabel('expiring', 22)).toBe('22 дня')
    expect(remainingLabel('expiring', 14)).toBe('14 дней')
  })

  it('день окончания — не «осталось 0 дней»', () => {
    expect(remainingLabel('expiring', 0)).toBe('Последний день')
  })

  it('просрочку называет просрочкой, а не отрицательным остатком', () => {
    expect(remainingLabel('expired', -1)).toBe('Просрочен на 1 день')
    expect(remainingLabel('expired', -7)).toBe('Просрочен на 7 дней')
  })

  it('у расторгнутого остатка нет', () => {
    expect(remainingLabel('terminated', -30)).toBe('—')
  })

  it('не начавшийся контракт не считает дни', () => {
    expect(remainingLabel('upcoming', 90)).toBe('Ещё не начался')
  })
})
