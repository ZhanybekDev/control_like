import { describe, expect, it } from 'vitest'
import {
  effectiveSubdivision,
  isSeconded,
  relatedSubdivisions,
  secondmentProblem,
  type SecondmentFields,
} from './secondment'

const HOME = 'Центральный аппарат'
const HOST = 'ПССИ Нарын'

function account(over: Partial<SecondmentFields> = {}): SecondmentFields {
  return { pssiName: HOME, ...over }
}

describe('isSeconded', () => {
  const seconded = account({
    secondedTo: HOST,
    secondedFrom: '2026-09-10',
    secondedUntil: '2026-09-20',
  })

  it('границы срока включаются в командировку', () => {
    expect(isSeconded(seconded, '2026-09-10')).toBe(true)
    expect(isSeconded(seconded, '2026-09-20')).toBe(true)
  })

  it('за границами — уже нет', () => {
    expect(isSeconded(seconded, '2026-09-09')).toBe(false)
    expect(isSeconded(seconded, '2026-09-21')).toBe(false)
  })

  it('без даты возвращения командировка бессрочная', () => {
    const open = account({ secondedTo: HOST, secondedFrom: '2026-09-10' })
    expect(isSeconded(open, '2028-01-01')).toBe(true)
  })

  it('незаполненные поля читаются как «не откомандирован»', () => {
    // Карточка приезжает и с сервера, где поля строго `null`, и из кода, где их
    // может не быть вовсе.
    expect(isSeconded(account(), '2026-09-15')).toBe(false)
    expect(isSeconded(account({ secondedTo: HOST }), '2026-09-15')).toBe(false)
  })
})

describe('effectiveSubdivision', () => {
  it('в срок — принимающее подразделение, вне срока — родное', () => {
    const seconded = account({
      secondedTo: HOST,
      secondedFrom: '2026-09-10',
      secondedUntil: '2026-09-20',
    })
    expect(effectiveSubdivision(seconded, '2026-09-15')).toBe(HOST)
    expect(effectiveSubdivision(seconded, '2026-09-25')).toBe(HOME)
  })
})

describe('relatedSubdivisions', () => {
  it('у откомандированного два подразделения, у остальных одно', () => {
    const seconded = account({ secondedTo: HOST, secondedFrom: '2026-09-01' })
    expect(relatedSubdivisions(seconded, '2026-09-15')).toEqual([HOME, HOST])
    expect(relatedSubdivisions(account(), '2026-09-15')).toEqual([HOME])
  })
})

describe('secondmentProblem', () => {
  // Правило возвращает ключ перевода — тест сверяет ключ, а не формулировку:
  // текст правят переводчики, а смысл проверки от этого меняться не должен.
  const t = (key: string): string => key
  const base = {
    pssiName: HOME,
    secondedTo: '',
    secondedFrom: '',
    secondedUntil: '',
  }

  it('пустая форма — не ошибка', () => {
    expect(secondmentProblem(base, t)).toBeNull()
  })

  it('даты без места ничего не описывают', () => {
    expect(
      secondmentProblem({ ...base, secondedFrom: '2026-09-10' }, t),
    ).toBe('secondment.pickDistrictOrClear')
  })

  it('место без даты отъезда', () => {
    expect(secondmentProblem({ ...base, secondedTo: HOST }, t)).toBe(
      'secondment.needFrom',
    )
  })

  it('возвращение раньше отъезда', () => {
    expect(
      secondmentProblem(
        {
          ...base,
          secondedTo: HOST,
          secondedFrom: '2026-09-20',
          secondedUntil: '2026-09-10',
        },
        t,
      ),
    ).toBe('secondment.untilBeforeFrom')
  })

  it('командировка в собственное подразделение', () => {
    expect(
      secondmentProblem(
        {
          ...base,
          secondedTo: HOME,
          secondedFrom: '2026-09-10',
        },
        t,
      ),
    ).toBe('secondment.samePlace')
  })

  it('срок без даты возврата допустим', () => {
    expect(
      secondmentProblem(
        {
          ...base,
          secondedTo: HOST,
          secondedFrom: '2026-09-10',
        },
        t,
      ),
    ).toBeNull()
  })
})
