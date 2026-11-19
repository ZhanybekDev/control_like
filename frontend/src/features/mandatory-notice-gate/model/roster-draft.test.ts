import { describe, expect, it } from 'vitest'
import type { RosterEntry } from '@/entities/mandatory-notice'
import {
  EMPTY_DRAFT,
  addedProblems,
  buildRosterDocument,
  displayDate,
  findDuplicate,
  hasChanges,
  isBlankPerson,
  draftProblems,
  rosterChangesPayload,
  type AddedPerson,
  type DocumentText,
  type RosterDraft,
} from './roster-draft'

const ROSTER: RosterEntry[] = [
  {
    accountId: 1,
    fullName: 'Асанова Айгуль',
    position: 'pos-a',
    phone: '+996700000001',
    secondment: { direction: 'out', pssiName: 'Сокулук', from: '2026-10-01', until: null },
  },
  { accountId: 2, fullName: 'Улуков Улан', position: null, phone: null, secondment: null },
  { accountId: 3, fullName: null, position: 'pos-b', phone: '+996700000003', secondment: null },
]

const TEXT: DocumentText = {
  noName: 'Без имени',
  position: (value) => `P(${value})`,
  subdivision: (value) => `S(${value})`,
  secondedOut: (pssi, from, until) => `out ${pssi} ${from ?? '-'} ${until ?? '-'}`,
  secondedIn: (pssi, from, until) => `in ${pssi} ${from ?? '-'} ${until ?? '-'}`,
  joinedNote: 'новый',
}

const person = (patch: Partial<AddedPerson>): AddedPerson => ({
  key: 1,
  fullName: 'Новиков Нурбек',
  position: 'pos-a',
  phone: '',
  ...patch,
})

describe('findDuplicate', () => {
  it('should_match_names_ignoring_case_spaces_and_yo', () => {
    expect(findDuplicate(person({ fullName: ' улуков   УЛАН ' }), ROSTER, [])).toBe('Улуков Улан')
  })

  it('should_match_the_phone_with_or_without_country_code', () => {
    expect(findDuplicate(person({ phone: '0700000003' }), ROSTER, [])).toBe('+996700000003')
  })

  it('should_compare_only_with_earlier_added_rows', () => {
    const first = person({ key: 1 })
    const second = person({ key: 2 })
    expect(findDuplicate(first, ROSTER, [first, second])).toBeNull()
    expect(findDuplicate(second, ROSTER, [first, second])).toBe('Новиков Нурбек')
  })
})

describe('addedProblems', () => {
  it('should_require_name_and_position_but_not_phone', () => {
    expect(addedProblems(person({}), ROSTER, [])).toEqual([])
    expect(
      addedProblems(person({ fullName: ' ', position: '', phone: '+996 (555) 12-34-56' }), ROSTER, []),
    ).toEqual(['noName', 'noPosition'])
  })

  it('should_ignore_a_row_nobody_has_filled_yet', () => {
    const blank = person({ fullName: '', position: '', phone: '+996 ' })
    expect(isBlankPerson(blank)).toBe(true)
    expect(addedProblems(blank, ROSTER, [])).toEqual([])
    const draft: RosterDraft = { ...EMPTY_DRAFT, added: [blank] }
    expect(hasChanges(draft)).toBe(false)
    expect(buildRosterDocument(ROSTER, draft, TEXT).joined).toEqual([])
  })

  it('should_reject_a_phone_that_is_not_kyrgyz', () => {
    expect(addedProblems(person({ phone: '+996 (50' }), ROSTER, [])).toEqual(['badPhone'])
  })
})

describe('buildRosterDocument', () => {
  it('should_keep_the_site_list_when_nothing_changed', () => {
    expect(hasChanges(EMPTY_DRAFT)).toBe(false)
    const content = buildRosterDocument(ROSTER, EMPTY_DRAFT, TEXT)
    expect(content.current).toEqual([
      { fullName: 'Асанова Айгуль', position: 'P(pos-a)', phone: '+996700000001', note: 'out S(Сокулук) 01.10.2026 -' },
      { fullName: 'Улуков Улан', position: '', phone: '', note: '' },
      { fullName: 'Без имени', position: 'P(pos-b)', phone: '+996700000003', note: '' },
    ])
    expect(content.left).toEqual([])
    expect(content.joined).toEqual([])
  })

  it('should_apply_removed_marked_and_added_people', () => {
    const draft: RosterDraft = {
      removed: new Set([2]),
      seconded: new Map([
        [1, 'Ысык-Ата'],
        [3, 'Аламүдүн'],
      ]),
      added: [person({ phone: '+996 (555) 12-34-56' })],
    }
    expect(hasChanges(draft)).toBe(true)
    const content = buildRosterDocument(ROSTER, draft, TEXT)
    expect(content.current.map((row) => row.note)).toEqual([
      'out S(Ысык-Ата) - -',
      'out S(Аламүдүн) - -',
      'новый',
    ])
    expect(content.left.map((row) => row.fullName)).toEqual(['Улуков Улан'])
    expect(content.joined).toEqual([
      { fullName: 'Новиков Нурбек', position: 'P(pos-a)', phone: '+996555123456', note: 'новый' },
    ])
  })
})

describe('draftProblems', () => {
  it('should_block_on_duplicates_and_report_empty_fields_separately', () => {
    expect(draftProblems(ROSTER, { ...EMPTY_DRAFT, added: [person({ fullName: 'Улуков Улан' })] })).toEqual({
      invalid: true,
      incomplete: false,
    })
    expect(draftProblems(ROSTER, { ...EMPTY_DRAFT, added: [person({ position: '' })] })).toEqual({
      invalid: false,
      incomplete: true,
    })
  })
})

describe('rosterChangesPayload', () => {
  it('should_send_raw_values_and_skip_blank_rows', () => {
    const draft: RosterDraft = {
      removed: new Set([2]),
      seconded: new Map([[1, 'Ысык-Ата']]),
      added: [
        person({ key: 1, fullName: ' Новиков Нурбек ', phone: '+996 (555) 12-34-56' }),
        person({ key: 2, fullName: 'Без Телефона', phone: '' }),
        person({ key: 3, fullName: '', position: '', phone: '' }),
      ],
    }
    expect(rosterChangesPayload(draft)).toEqual({
      removed: [2],
      seconded: [{ accountId: 1, pssiName: 'Ысык-Ата' }],
      added: [
        { fullName: 'Новиков Нурбек', position: 'pos-a', phone: '+996555123456' },
        { fullName: 'Без Телефона', position: 'pos-a', phone: null },
      ],
    })
  })
})

describe('displayDate', () => {
  it('should_turn_iso_into_day_month_year', () => {
    expect(displayDate('2026-10-22')).toBe('22.10.2026')
  })
})
