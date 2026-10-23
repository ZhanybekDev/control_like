import { describe, expect, it } from 'vitest'
import type { ActivityRow } from '../api/activity-api'
import { applyFilters, countByStatus, pssiOptions, statusOf } from './segment'

const row = (overrides: Partial<ActivityRow>): ActivityRow => ({
  accountId: 1,
  fullName: 'Иван Иванов',
  pssiName: 'Центральный аппарат',
  linked: true,
  reports: 0,
  tasksAccepted: 0,
  tasksTotal: 0,
  proposals: 0,
  ...overrides,
})

const writes = row({ accountId: 1, fullName: 'Аида', reports: 5 })
const silent = row({ accountId: 2, fullName: 'Борис', reports: 0 })
const unlinked = row({ accountId: 3, fullName: 'Виктор', linked: false, pssiName: 'ПССИ Ош' })
const partial = row({ accountId: 4, fullName: 'Гуля', pssiName: 'ПССИ Ош', reports: 2 })

describe('statusOf', () => {
  it('есть отчёты — пишет КПД', () => {
    expect(statusOf(writes)).toBe('writes')
  })

  it('смены есть, отчётов нет — не пишет', () => {
    expect(statusOf(silent)).toBe('silent')
  })

  it('хотя бы один отчёт уже считается «пишет»', () => {
    // Полноту закрытия видно в колонке «2 / 5»; состояние отвечает на другой вопрос —
    // взялся человек за это вообще или нет.
    expect(statusOf(partial)).toBe('writes')
  })

  it('без привязанного Telegram — «не подключён», а не «не пишет»', () => {
    // Разные состояния: за первым идут, второе решается подключением. Смешать их значит
    // гонять руководителя за теми, кто физически не может отметиться.
    expect(statusOf(unlinked)).toBe('unlinked')
  })

  it('без Telegram остаётся «не подключён», даже если смен нет и быть не может', () => {
    expect(statusOf(row({ linked: false, reports: 0 }))).toBe('unlinked')
  })
})

describe('countByStatus', () => {
  it('считает все три состояния', () => {
    expect(countByStatus([writes, silent, unlinked, partial])).toEqual({
      writes: 2,
      silent: 1,
      unlinked: 1,
    })
  })

  it('пустой список — нули, а не пропуски', () => {
    expect(countByStatus([])).toEqual({ writes: 0, silent: 0, unlinked: 0 })
  })
})

describe('applyFilters', () => {
  const all = [writes, silent, unlinked, partial]

  it('находит командированного в обоих районах, не дублирует общую сводку', () => {
    const seconded = row({pssiName: 'Центральный аппарат', homePssiName: 'ПССИ Свердловского района', secondedTo: 'Центральный аппарат', reports: 5})
    for (const pssi of ['all', 'ПССИ Свердловского района', 'Центральный аппарат']) {
      expect(applyFilters([seconded], {status: 'all', pssi, search: ''})).toEqual([seconded])
    }
    expect(pssiOptions([seconded])).toEqual(['ПССИ Свердловского района', 'Центральный аппарат'])
  })

  it('фильтрует место командировки вместе с районом, состоянием и поиском', () => {
    const seconded = row({fullName: 'Аида', pssiName: 'ПССИ Свердловского района', secondedTo: 'Центральный аппарат', reports: 5})
    const filters = {status: 'writes' as const, pssi: seconded.pssiName, search: 'аид', secondedTo: 'Центральный аппарат'}
    expect(applyFilters([seconded, writes], filters)).toEqual([seconded])
    expect(applyFilters([seconded], {...filters, secondedTo: 'ПССИ Ош'})).toEqual([])
  })

  it('без фильтров отдаёт всех', () => {
    expect(applyFilters(all, { status: 'all', pssi: 'all', search: '' })).toHaveLength(4)
  })

  it('фильтр по состоянию', () => {
    const result = applyFilters(all, { status: 'silent', pssi: 'all', search: '' })

    expect(result.map((item) => item.fullName)).toEqual(['Борис'])
  })

  it('фильтр по ПССИ', () => {
    const result = applyFilters(all, { status: 'all', pssi: 'ПССИ Ош', search: '' })

    expect(result.map((item) => item.fullName)).toEqual(['Виктор', 'Гуля'])
  })

  it('состояние и ПССИ складываются', () => {
    const result = applyFilters(all, { status: 'writes', pssi: 'ПССИ Ош', search: '' })

    expect(result.map((item) => item.fullName)).toEqual(['Гуля'])
  })

  it('поиск по части имени и без учёта регистра', () => {
    expect(applyFilters(all, { status: 'all', pssi: 'all', search: 'бор' })).toHaveLength(1)
    expect(applyFilters(all, { status: 'all', pssi: 'all', search: 'БОР' })).toHaveLength(1)
  })

  it('пробелы в поиске не отсекают всех', () => {
    expect(applyFilters(all, { status: 'all', pssi: 'all', search: '   ' })).toHaveLength(4)
  })

  it('ничего не найдено — пустой список, а не весь', () => {
    expect(applyFilters(all, { status: 'all', pssi: 'all', search: 'Пётр' })).toEqual([])
  })
})

describe('pssiOptions', () => {
  it('уникальные значения по алфавиту', () => {
    // «П» в русском алфавите раньше «Ц» — порядок именно такой.
    expect(pssiOptions([partial, writes, unlinked, silent])).toEqual([
      'ПССИ Ош',
      'Центральный аппарат',
    ])
  })

  it('пустой список — пустой справочник', () => {
    expect(pssiOptions([])).toEqual([])
  })
})
