import { describe, expect, it } from 'vitest'
import { recipientsText } from './recipients-text'

describe('recipientsText', () => {
  it('should_number_people_with_position_unit_and_phone', () => {
    const text = recipientsText(
      'Приказ\nНе нажали «Сделал»:',
      [
        { accountId: 1, fullName: 'Асанов Асан', position: 'Сот аткаруучу', pssiName: 'ПССИ Ош', phone: '+996555000111', ackedAt: null, answer: null, clickedAt: null, rosterChangesAt: null, attended: null },
        { accountId: 2, fullName: null, position: null, pssiName: null, phone: null, ackedAt: null, answer: null, clickedAt: null, rosterChangesAt: null, attended: null },
      ],
      'Без имени',
    )

    expect(text).toBe(
      [
        'Приказ',
        'Не нажали «Сделал»:',
        '1. Асанов Асан — Сот аткаруучу, ПССИ Ош, +996555000111',
        '2. Без имени',
      ].join('\n'),
    )
  })
})
