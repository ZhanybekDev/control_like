import { describe, expect, it } from 'vitest'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '@/entities/account'
import {
  buildPositionOptions,
  buildSubdivisionOptions,
  buildSecondmentOptions,
  matchesAccountFilters,
} from './filters'

// Подписи «все» и «без должности» приходят из перевода — здесь подставляются
// русские, на них же написаны ожидания.
const ALL_SUBDIVISIONS_LABEL = 'Все районы'
const POSITION_LABELS = { all: 'Все должности', none: 'Без должности' }
import { ALL_POSITIONS, ALL_SUBDIVISIONS, NO_POSITION } from './types'

function account(
  id: number,
  pssiName: string,
  position: string | null,
): Account {
  return {
    id,
    username: `user${id}`,
    fullName: `Сотрудник ${id}`,
    pssiName,
    position,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    telegramChatId: null,
    phone: '+996509311322',
    isActive: true,
    isContractor: false,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
  }
}

const ACCOUNTS: Account[] = [
  account(1, CENTRAL_OFFICE_PSSI_NAME, 'Специалист'),
  account(2, CENTRAL_OFFICE_PSSI_NAME, 'Директор'),
  account(3, 'ПССИ Нарын', 'Специалист'),
  account(4, 'ПССИ Нарын', null),
]

describe('matchesAccountFilters', () => {
  it('should_match_legacy_kyrgyz_letters_to_the_russian_alphabet_filter_value', () => {
    const legacyAccount = account(
      5,
      'Чүй облусунун Жайыл райондук САКБмү',
      'Специалист',
    )
    const filters = {
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: 'Чуй облусунун Жайыл райондук САКБмү',
      position: ALL_POSITIONS,
    }

    expect(matchesAccountFilters(legacyAccount, filters)).toBe(true)
  })

  it('should_keep_everyone_when_no_subdivision_and_no_position_is_picked', () => {
    const filters = {
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
    }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)),
    ).toHaveLength(4)
  })

  it('should_keep_only_the_picked_subdivision', () => {
    const filters = { secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: ALL_POSITIONS }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([3, 4])
  })

  it('should_keep_only_the_picked_position', () => {
    const filters = { secondedTo: ALL_SUBDIVISIONS, subdivision: ALL_SUBDIVISIONS, position: 'Специалист' }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([1, 3])
  })

  it('should_narrow_by_subdivision_and_position_together', () => {
    const filters = { secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: 'Специалист' }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([3])
  })

  it('should_match_an_account_without_a_position_by_the_no_position_option', () => {
    const filters = { secondedTo: ALL_SUBDIVISIONS, subdivision: ALL_SUBDIVISIONS, position: NO_POSITION }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([4])
  })
})

describe('откомандированные', () => {
  const seconded = {
    ...account(5, CENTRAL_OFFICE_PSSI_NAME, 'Специалист'),
    secondedTo: 'ПССИ Нарын',
    secondedFrom: '2000-01-01',
    secondedUntil: null,
  }

  it('фильтр по району находит того, кто работает там по командировке', () => {
    // Кадровик, отбирая район, ищет тех, кто работает там сейчас, а не тех, за
    // кем район числится.
    const filters = { secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: ALL_POSITIONS }
    expect(matchesAccountFilters(seconded, filters)).toBe(true)
  })

  it('сохраняет его и в родном районе', () => {
    const filters = {
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: CENTRAL_OFFICE_PSSI_NAME,
      position: ALL_POSITIONS,
    }
    expect(matchesAccountFilters(seconded, filters)).toBe(true)
  })

  it('после срока командировки он снова в своём районе', () => {
    const returned = { ...seconded, secondedUntil: '2000-02-01' }
    const filters = {
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: CENTRAL_OFFICE_PSSI_NAME,
      position: ALL_POSITIONS,
    }
    expect(matchesAccountFilters(returned, filters)).toBe(true)
  })

  it('счётчики двух районов включают его, общий счётчик считает один раз', () => {
    const options = buildSubdivisionOptions(
      [...ACCOUNTS, seconded],
      ['ПССИ Нарын'],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )
    expect(options.find((o) => o.value === 'ПССИ Нарын')?.count).toBe(3)
    expect(options.find((o) => o.value === CENTRAL_OFFICE_PSSI_NAME)?.count).toBe(3)
    expect(options[0].count).toBe(5)
  })

  it('совмещает родной район и место командировки', () => {
    expect(matchesAccountFilters(seconded, {
      subdivision: CENTRAL_OFFICE_PSSI_NAME,
      position: ALL_POSITIONS,
      secondedTo: 'ПССИ Нарын',
    })).toBe(true)
    expect(matchesAccountFilters({ ...seconded, secondedUntil: '2000-02-01' }, {
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
      secondedTo: 'ПССИ Нарын',
    })).toBe(false)
    expect(matchesAccountFilters({ ...seconded, secondedFrom: '2099-01-01' }, {
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
      secondedTo: 'ПССИ Нарын',
    })).toBe(false)
  })

  it('направления содержат только действующие командировки и сохраняют выбранный пустой вариант', () => {
    const options = buildSecondmentOptions([
      ...ACCOUNTS, seconded,
      { ...seconded, id: 6, secondedUntil: '2000-02-01', secondedTo: 'ПССИ Ош' },
    ], 'ПССИ Ош', 'Все направления')
    expect(options).toContainEqual({value: 'ПССИ Нарын', label: 'ПССИ Нарын', count: 1})
    expect(options).toContainEqual({value: 'ПССИ Ош', label: 'ПССИ Ош', count: 0})
  })
})

describe('buildSubdivisionOptions', () => {
  it('should_count_legacy_chuy_accounts_under_the_configured_subdivision', () => {
    const legacyAccount = account(
      5,
      'Чүй облусунун Жайыл райондук САКБмү',
      'Специалист',
    )
    const configured = 'Чуй облусунун Жайыл райондук САКБмү'

    const options = buildSubdivisionOptions(
      [legacyAccount],
      [configured],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )

    expect(options.find((option) => option.value === configured)).toEqual({
      value: configured,
      label: 'Чуй облусунун Жайыл райондук САКБму',
      count: 1,
    })
  })

  it('should_offer_configured_subdivisions_even_when_they_have_no_employees', () => {
    const options = buildSubdivisionOptions(
      ACCOUNTS,
      ['ПССИ Нарын', 'Чүй облусунун Аламүдүн райондук САКБмү'],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )

    expect(
      options.find(
        (option) => option.value === 'Чүй облусунун Аламүдүн райондук САКБмү',
      ),
    ).toEqual({
      value: 'Чүй облусунун Аламүдүн райондук САКБмү',
      label: 'Чуй облусунун Аламудун райондук САКБму',
      count: 0,
    })
  })

  it('should_not_create_filter_options_from_account_values_outside_configuration', () => {
    const options = buildSubdivisionOptions(
      ACCOUNTS,
      [CENTRAL_OFFICE_PSSI_NAME],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )

    expect(options.some((option) => option.value === 'ПССИ Нарын')).toBe(false)
  })

  it('should_lead_with_the_all_option_counting_everyone', () => {
    const [first] = buildSubdivisionOptions(
      ACCOUNTS,
      [],
      CENTRAL_OFFICE_PSSI_NAME,
      ALL_SUBDIVISIONS_LABEL,
    )
    expect(first).toEqual({
      value: ALL_SUBDIVISIONS,
      label: 'Все районы',
      count: 4,
    })
  })

  it('should_count_employees_per_subdivision', () => {
    const options = buildSubdivisionOptions(
      ACCOUNTS,
      ['ПССИ Нарын'],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )
    expect(
      options.find((o) => o.value === CENTRAL_OFFICE_PSSI_NAME)?.count,
    ).toBe(2)
    expect(options.find((o) => o.value === 'ПССИ Нарын')?.count).toBe(2)
  })

  it('should_keep_the_picked_subdivision_even_when_nobody_is_left_in_it', () => {
    // Иначе выбранный район исчез бы вместе с последним уволенным, и таблица
    // выглядела бы пустой без причины.
    const options = buildSubdivisionOptions(
      ACCOUNTS,
      [],
      'ПССИ Талас',
      ALL_SUBDIVISIONS_LABEL,
    )
    expect(options.find((o) => o.value === 'ПССИ Талас')).toEqual({
      value: 'ПССИ Талас',
      label: 'ПССИ Талас',
      count: 0,
    })
  })

  it('should_always_offer_the_central_office', () => {
    // Умолчание фильтра — оно обязано быть в списке даже на пустой базе.
    const options = buildSubdivisionOptions(
      [],
      [],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )
    expect(options.map((o) => o.value)).toEqual([
      ALL_SUBDIVISIONS,
      CENTRAL_OFFICE_PSSI_NAME,
    ])
  })
})

describe('buildPositionOptions', () => {
  it('should_count_positions_within_the_picked_subdivision_only', () => {
    const options = buildPositionOptions(
      ACCOUNTS,
      CENTRAL_OFFICE_PSSI_NAME,
      ALL_POSITIONS,
      POSITION_LABELS,
    )
    expect(options.find((o) => o.value === 'Специалист')?.count).toBe(1)
    expect(options.find((o) => o.value === 'Директор')?.count).toBe(1)
  })

  it('should_keep_a_position_absent_from_the_subdivision_with_a_zero_count', () => {
    // Кнопка остаётся на месте: включённый фильтр должен быть виден, а ноль
    // объясняет пустую таблицу.
    const options = buildPositionOptions(
      ACCOUNTS,
      'ПССИ Нарын',
      ALL_POSITIONS,
      POSITION_LABELS,
    )
    expect(options.find((o) => o.value === 'Директор')?.count).toBe(0)
  })

  it('should_put_the_no_position_toggle_last', () => {
    const options = buildPositionOptions(
      ACCOUNTS,
      ALL_SUBDIVISIONS,
      ALL_POSITIONS,
      POSITION_LABELS,
    )
    expect(options.at(-1)).toEqual({
      value: NO_POSITION,
      label: 'Без должности',
      count: 1,
    })
  })

  it('should_offer_no_position_only_when_such_an_account_exists', () => {
    const options = buildPositionOptions(
      ACCOUNTS.slice(0, 3),
      ALL_SUBDIVISIONS,
      ALL_POSITIONS,
      POSITION_LABELS,
    )
    expect(options.map((o) => o.value)).toEqual([
      ALL_POSITIONS,
      'Директор',
      'Специалист',
    ])
  })

  it('should_lead_with_the_all_option_counting_the_subdivision', () => {
    const [first] = buildPositionOptions(
      ACCOUNTS,
      CENTRAL_OFFICE_PSSI_NAME,
      ALL_POSITIONS,
      POSITION_LABELS,
    )
    expect(first).toEqual({
      value: ALL_POSITIONS,
      label: 'Все должности',
      count: 2,
    })
  })

  it('should_keep_a_picked_position_that_nobody_holds_any_more', () => {
    const options = buildPositionOptions(
      ACCOUNTS,
      ALL_SUBDIVISIONS,
      'Стажёр',
      POSITION_LABELS,
    )
    expect(options.find((o) => o.value === 'Стажёр')).toEqual({
      value: 'Стажёр',
      label: 'Стажёр',
      count: 0,
    })
  })
})
