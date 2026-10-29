import { describe, expect, it } from 'vitest'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '@/entities/account'
import type { ConfigOption } from '@/entities/config-option'
import {
  DEFAULT_ACCOUNTS_FILTERS,
  buildRegionOptions,
  accountRegions,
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

describe('области пользователей', () => {
  const subdivisions: ConfigOption[] = [
    { id: 1, category: 'subdivision', value: 'ПССИ Нарын', regionId: 7, region: { id: 7, name: 'Нарынская область' } },
    { id: 2, category: 'subdivision', value: 'ПССИ Ат-Баши', regionId: 7, region: { id: 7, name: 'Нарынская область' } },
    { id: 3, category: 'subdivision', value: 'Чуй облусунун Жайыл райондук САКБмү', regionId: 8, region: { id: 8, name: 'Чуйская область' } },
    { id: 4, category: 'subdivision', value: 'ПССИ Ош', regionId: 9, region: { id: 9, name: 'Ошская область' } },
  ]
  const filters = { ...DEFAULT_ACCOUNTS_FILTERS, subdivision: ALL_SUBDIVISIONS, region: '7' }
  const seconded = { ...ACCOUNTS[0], secondedTo: 'ПССИ Нарын', secondedFrom: '2000-01-01', secondedUntil: null }

  it('сужает выборку по справочнику, включая подразделения без области в названии', () => {
    expect(ACCOUNTS.filter((a) => matchesAccountFilters(a, filters, subdivisions)).map((a) => a.id)).toEqual([3, 4])
    expect(matchesAccountFilters(account(5, 'Неизвестное ПССИ', null), filters, subdivisions)).toBe(false)
    expect(matchesAccountFilters(ACCOUNTS[0], { ...filters, region: '' }, subdivisions)).toBe(true)
    expect(matchesAccountFilters(ACCOUNTS[2], filters, [])).toBe(false)
  })

  it('учитывает нормализацию кыргызских букв', () => {
    const legacy = account(5, 'Чүй облусунун Жайыл райондук САКБмү', null)
    expect(matchesAccountFilters(legacy, { ...filters, region: '8' }, subdivisions)).toBe(true)
    expect(accountRegions(legacy, subdivisions).map((r) => r.name)).toEqual(['Чуйская область'])
  })

  it('совмещает область с районом, должностью и назначением', () => {
    expect(matchesAccountFilters(ACCOUNTS[2], { ...filters, position: 'Специалист' }, subdivisions)).toBe(true)
    expect(matchesAccountFilters(ACCOUNTS[3], { ...filters, position: 'Специалист' }, subdivisions)).toBe(false)
    expect(matchesAccountFilters(ACCOUNTS[2], { ...filters, subdivision: CENTRAL_OFFICE_PSSI_NAME }, subdivisions)).toBe(false)
    expect(matchesAccountFilters(seconded, { ...filters, subdivision: CENTRAL_OFFICE_PSSI_NAME, secondedTo: 'ПССИ Нарын' }, subdivisions)).toBe(true)
  })

  it('принимающая область видит только действующие командировки', () => {
    expect(matchesAccountFilters(seconded, filters, subdivisions)).toBe(true)
    expect(matchesAccountFilters({ ...seconded, secondedFrom: '2099-01-01' }, filters, subdivisions)).toBe(false)
    expect(matchesAccountFilters({ ...seconded, secondedUntil: '2000-01-01' }, filters, subdivisions)).toBe(false)
    const both = { ...seconded, pssiName: subdivisions[2].value }
    expect(matchesAccountFilters(both, filters, subdivisions)).toBe(true)
    expect(matchesAccountFilters(both, { ...filters, region: '8' }, subdivisions)).toBe(true)
  })

  it('счётчики области и общего списка не дублируют одного человека', () => {
    const sameRegion = { ...seconded, id: 5, pssiName: 'ПССИ Ат-Баши' }
    const options = buildRegionOptions([...ACCOUNTS, sameRegion], subdivisions, 'Все области')
    expect(options[0].count).toBe(5)
    expect(options.find((o) => o.value === '7')?.count).toBe(3)
    expect(options.find((o) => o.value === '8')?.count).toBe(0)
    expect(options.find((o) => o.value === '9')?.count).toBe(0)
    expect(options.filter((o) => o.value === '7')).toHaveLength(1)
  })

  it('счётчики областей учитывают выбранное назначение', () => {
    const options = buildRegionOptions([...ACCOUNTS, seconded], subdivisions, 'Все области', 'ПССИ Нарын')
    expect(options[0].count).toBe(1)
    expect(options.find((o) => o.value === '7')?.count).toBe(1)
    expect(buildRegionOptions(ACCOUNTS, [], 'Все области')).toEqual([{ value: '', label: 'Все области', count: 4 }])
  })

  it('сохраняет должности и направления с нулевым счётчиком в выбранной области', () => {
    const positions = buildPositionOptions(ACCOUNTS, '', '', POSITION_LABELS, '', '7', subdivisions)
    expect(positions[0].count).toBe(2)
    expect(positions.find((o) => o.value === 'Директор')?.count).toBe(0)
    expect(positions.find((o) => o.value === 'Специалист')?.count).toBe(1)
    expect(positions.find((o) => o.value === NO_POSITION)?.count).toBe(1)
    const options = buildSecondmentOptions([
      seconded,
      { ...seconded, id: 8, pssiName: subdivisions[2].value, secondedTo: 'ПССИ Ош' },
    ], '', 'Все направления', '7', subdivisions)
    expect(options[0].count).toBe(1)
    expect(options.find((o) => o.value === 'ПССИ Нарын')?.count).toBe(1)
    expect(options.find((o) => o.value === 'ПССИ Ош')?.count).toBe(0)
  })
})

describe('matchesAccountFilters', () => {
  it('should_match_legacy_kyrgyz_letters_to_the_russian_alphabet_filter_value', () => {
    const legacyAccount = account(
      5,
      'Чүй облусунун Жайыл райондук САКБмү',
      'Специалист',
    )
    const filters = { region: ALL_SUBDIVISIONS,
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: 'Чуй облусунун Жайыл райондук САКБмү',
      position: ALL_POSITIONS,
    }

    expect(matchesAccountFilters(legacyAccount, filters)).toBe(true)
  })

  it('should_keep_everyone_when_no_subdivision_and_no_position_is_picked', () => {
    const filters = { region: ALL_SUBDIVISIONS,
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
    }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)),
    ).toHaveLength(4)
  })

  it('should_keep_only_the_picked_subdivision', () => {
    const filters = { region: ALL_SUBDIVISIONS, secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: ALL_POSITIONS }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([3, 4])
  })

  it('should_keep_only_the_picked_position', () => {
    const filters = { region: ALL_SUBDIVISIONS, secondedTo: ALL_SUBDIVISIONS, subdivision: ALL_SUBDIVISIONS, position: 'Специалист' }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([1, 3])
  })

  it('should_narrow_by_subdivision_and_position_together', () => {
    const filters = { region: ALL_SUBDIVISIONS, secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: 'Специалист' }
    expect(
      ACCOUNTS.filter((a) => matchesAccountFilters(a, filters)).map(
        (a) => a.id,
      ),
    ).toEqual([3])
  })

  it('should_match_an_account_without_a_position_by_the_no_position_option', () => {
    const filters = { region: ALL_SUBDIVISIONS, secondedTo: ALL_SUBDIVISIONS, subdivision: ALL_SUBDIVISIONS, position: NO_POSITION }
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
    const filters = { region: ALL_SUBDIVISIONS, secondedTo: ALL_SUBDIVISIONS, subdivision: 'ПССИ Нарын', position: ALL_POSITIONS }
    expect(matchesAccountFilters(seconded, filters)).toBe(true)
  })

  it('сохраняет его и в родном районе', () => {
    const filters = { region: ALL_SUBDIVISIONS,
      secondedTo: ALL_SUBDIVISIONS,
      subdivision: CENTRAL_OFFICE_PSSI_NAME,
      position: ALL_POSITIONS,
    }
    expect(matchesAccountFilters(seconded, filters)).toBe(true)
  })

  it('после срока командировки он снова в своём районе', () => {
    const returned = { ...seconded, secondedUntil: '2000-02-01' }
    const filters = { region: ALL_SUBDIVISIONS,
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
      region: ALL_SUBDIVISIONS,
      subdivision: CENTRAL_OFFICE_PSSI_NAME,
      position: ALL_POSITIONS,
      secondedTo: 'ПССИ Нарын',
    })).toBe(true)
    expect(matchesAccountFilters({ ...seconded, secondedUntil: '2000-02-01' }, {
      region: ALL_SUBDIVISIONS,
      subdivision: ALL_SUBDIVISIONS,
      position: ALL_POSITIONS,
      secondedTo: 'ПССИ Нарын',
    })).toBe(false)
    expect(matchesAccountFilters({ ...seconded, secondedFrom: '2099-01-01' }, {
      region: ALL_SUBDIVISIONS,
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
  it('counts an employee by subdivision id after the configured name changes', () => {
    const renamed: ConfigOption = {
      id: 19,
      category: 'subdivision',
      value: 'Кадамжай райондук САКБ',
    }
    const employee = {
      ...account(19, 'Кадамжай райондук САКБмү', 'Улук сот аткаруучу'),
      subdivisionId: 19,
    }

    const options = buildSubdivisionOptions(
      [employee],
      [renamed],
      ALL_SUBDIVISIONS,
      ALL_SUBDIVISIONS_LABEL,
    )

    expect(
      options.find((option) => option.value === renamed.value)?.count,
    ).toBe(1)
    expect(
      matchesAccountFilters(
        employee,
        {
          region: ALL_SUBDIVISIONS,
          secondedTo: ALL_SUBDIVISIONS,
          subdivision: renamed.value,
          position: ALL_POSITIONS,
        },
        [renamed],
      ),
    ).toBe(true)
  })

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
