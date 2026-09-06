import { describe, expect, it } from 'vitest'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { DirectoryEntry } from '../model/types'
import {
  birthdayCountsByMonth,
  birthdayDaysByMonth,
  birthdaysByDay,
  birthdayTimeline,
  monthBirthdays,
  todayInAppZone,
  turningAge,
} from './birthdays'

// Лента собирается из справочной записи, а не из полного аккаунта: ПИН и
// телефон коллеги браузеру рядового сотрудника больше не отдаются вовсе.
function account(
  overrides: Partial<DirectoryEntry> & { id: number },
): DirectoryEntry {
  return {
    username: `user${overrides.id}`,
    fullName: null,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    secondedTo: null,
    birthDate: null,
    isActive: true,
    hasAvatar: false,
    updatedAt: '',
    ...overrides,
  }
}

const JULY_16 = { year: 2026, month: 7, day: 16 }
// Смотрящий из центрального аппарата — как и фикстуры аккаунтов выше.
const SCOPE = { today: JULY_16, pssiName: CENTRAL_OFFICE_PSSI_NAME }

describe('todayInAppZone', () => {
  // 20:00 UTC — это уже 02:00 следующих суток в Бишкеке (UTC+6). Проверяем саму
  // конверсию зоны: TZ процесса задаётся до старта Node и из теста не меняется.
  it('should_return_the_bishkek_calendar_date_not_the_utc_one', () => {
    expect(todayInAppZone(new Date('2026-07-31T20:00:00Z'))).toEqual({
      year: 2026,
      month: 8,
      day: 1,
    })
  })

  it('should_keep_the_same_day_for_midday_utc', () => {
    expect(todayInAppZone(new Date('2026-07-31T09:00:00Z'))).toEqual({
      year: 2026,
      month: 7,
      day: 31,
    })
  })
})

describe('turningAge', () => {
  it('should_return_the_age_reached_in_the_given_year', () => {
    expect(turningAge('1990-06-15', 2026)).toBe(36)
  })

  it('should_throw_on_a_malformed_date_instead_of_guessing', () => {
    expect(() => turningAge('not-a-date', 2026)).toThrow()
  })
})

describe('birthdaysByDay', () => {
  it('should_group_people_by_month_day', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: '1990-06-15' }),
        account({ id: 2, birthDate: '1985-06-15' }),
        account({ id: 3, birthDate: '2000-01-02' }),
      ],
      2026,
      SCOPE,
    )

    expect(result.get('06-15')).toHaveLength(2)
    expect(result.get('01-02')).toHaveLength(1)
  })

  it('should_compute_turning_age_for_the_requested_year', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '1990-06-15' })],
      2026,
      SCOPE,
    )

    expect(result.get('06-15')?.[0].turningAge).toBe(36)
  })

  it('should_show_february_29_on_the_28th_in_a_common_year', () => {
    const accounts = [account({ id: 1, birthDate: '2000-02-29' })]

    expect(birthdaysByDay(accounts, 2026, SCOPE).has('02-28')).toBe(true)
    expect(birthdaysByDay(accounts, 2028, SCOPE).has('02-29')).toBe(true)
  })

  // Календарь замкнут на подразделение смотрящего: чужие ПССИ в него не
  // попадают ни в какую сторону.
  it('should_exclude_accounts_from_other_units', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: '1990-06-15', pssiName: 'ПССИ Ош' }),
        account({ id: 2, birthDate: '1991-06-15', pssiName: 'ПССИ Нарын' }),
      ],
      2026,
      SCOPE,
    )

    expect(result.size).toBe(0)
  })

  // Уехавший в командировку виден обеим сторонам: в родном районе его знают
  // дольше всех, а в принимающем он работает прямо сейчас.
  it('показывает откомандированного и дома, и в принимающем районе', () => {
    const seconded = account({
      id: 3,
      birthDate: '1990-06-15',
      pssiName: 'ПССИ Ош',
      secondedTo: CENTRAL_OFFICE_PSSI_NAME,
    })

    const atHost = birthdaysByDay([seconded], 2026, SCOPE)
    const atHome = birthdaysByDay([seconded], 2026, {
      today: JULY_16,
      pssiName: 'ПССИ Ош',
    })

    expect(atHost.get('06-15')?.map((event) => event.account.id)).toEqual([3])
    expect(atHome.get('06-15')?.map((event) => event.account.id)).toEqual([3])
  })

  // Справочник отдаёт уже посчитанное сервером место: сроков у него нет, и
  // считать по ним значило бы всегда получать «не откомандирован».
  it('не показывает в чужом районе того, кто туда не откомандирован', () => {
    const result = birthdaysByDay(
      [account({ id: 4, birthDate: '1990-06-15', pssiName: 'ПССИ Ош' })],
      2026,
      SCOPE,
    )

    expect(result.size).toBe(0)
  })

  it('should_keep_only_the_viewers_unit_when_units_are_mixed', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: '1990-06-15', pssiName: 'ПССИ Ош' }),
        account({ id: 2, birthDate: '1991-06-15' }),
      ],
      2026,
      SCOPE,
    )

    expect(result.get('06-15')?.map((event) => event.account.id)).toEqual([2])
  })

  // Симметрия: региональный сотрудник видит своих, а центральный аппарат для
  // него так же скрыт, как регионы скрыты от центрального.
  it('should_show_a_regional_viewer_their_own_unit_and_hide_the_others', () => {
    const accounts = [
      account({ id: 1, birthDate: '1990-06-15' }),
      account({ id: 2, birthDate: '1991-06-15', pssiName: 'ПССИ Ош' }),
      account({ id: 3, birthDate: '1992-06-15', pssiName: 'ПССИ Нарын' }),
    ]

    const result = birthdaysByDay(accounts, 2026, {
      today: JULY_16,
      pssiName: 'ПССИ Ош',
    })

    expect(result.get('06-15')?.map((event) => event.account.id)).toEqual([2])
  })

  it('should_exclude_deactivated_accounts', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '1990-06-15', isActive: false })],
      2026,
      SCOPE,
    )

    expect(result.size).toBe(0)
  })

  it('should_exclude_null_malformed_and_impossible_dates', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: null }),
        account({ id: 2, birthDate: '15.06.1990' }),
        account({ id: 3, birthDate: '1990-02-30' }),
      ],
      2026,
      SCOPE,
    )

    expect(result.size).toBe(0)
  })

  // Формально валидная дата из будущего — типичная опечатка в <input type="date">.
  // Без отсечки в панели появилось бы «исполняется −24».
  it('should_exclude_a_birth_year_in_the_future', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '2050-01-01' })],
      2026,
      SCOPE,
    )

    expect(result.size).toBe(0)
  })

  it('should_order_same_day_people_by_name_with_nameless_last', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, fullName: null, birthDate: '1990-06-15' }),
        account({ id: 2, fullName: 'Яковлев Я.', birthDate: '1991-06-15' }),
        account({ id: 3, fullName: 'Абдиев А.', birthDate: '1992-06-15' }),
      ],
      2026,
      SCOPE,
    )

    expect(result.get('06-15')?.map((event) => event.account.id)).toEqual([
      3, 2, 1,
    ])
  })
})

describe('monthBirthdays', () => {
  it('should_return_only_the_requested_month_sorted_by_day', () => {
    const result = monthBirthdays(
      [
        account({ id: 1, birthDate: '1990-07-24' }),
        account({ id: 2, birthDate: '1990-07-08' }),
        account({ id: 3, birthDate: '1990-09-10' }),
      ],
      2026,
      7,
      SCOPE,
    )

    expect(result.map((event) => event.account.id)).toEqual([2, 1])
    expect(result.map((event) => event.day)).toEqual([8, 24])
  })

  it('should_sign_days_until_so_past_dates_are_negative', () => {
    const result = monthBirthdays(
      [
        account({ id: 1, birthDate: '1990-07-08' }),
        account({ id: 2, birthDate: '1990-07-16' }),
        account({ id: 3, birthDate: '1990-07-24' }),
      ],
      2026,
      7,
      SCOPE,
    )

    expect(result.map((event) => event.daysUntil)).toEqual([-8, 0, 8])
  })

  // Возраст берётся от года листаемого месяца, а не от сегодняшнего.
  it('should_age_people_from_the_browsed_year', () => {
    const accounts = [account({ id: 1, birthDate: '1990-03-10' })]

    expect(monthBirthdays(accounts, 2026, 3, SCOPE)[0].turningAge).toBe(36)
    expect(monthBirthdays(accounts, 2030, 3, SCOPE)[0].turningAge).toBe(40)
  })

  it('should_return_nothing_for_a_month_without_birthdays', () => {
    const result = monthBirthdays(
      [account({ id: 1, birthDate: '1990-07-08' })],
      2026,
      10,
      SCOPE,
    )

    expect(result).toEqual([])
  })

  it('should_exclude_other_units_deactivated_and_unusable_dates', () => {
    const result = monthBirthdays(
      [
        account({ id: 1, birthDate: '1990-07-20', isActive: false }),
        account({ id: 2, birthDate: null }),
        account({ id: 3, birthDate: '2050-07-20' }),
        account({ id: 4, birthDate: '1990-07-21', pssiName: 'ПССИ Ош' }),
      ],
      2026,
      7,
      SCOPE,
    )

    expect(result).toEqual([])
  })
})

describe('birthdayCountsByMonth', () => {
  it('should_return_twelve_slots_with_zeros_for_empty_months', () => {
    const counts = birthdayCountsByMonth(
      [
        account({ id: 1, birthDate: '1990-01-10' }),
        account({ id: 2, birthDate: '1991-01-20' }),
        account({ id: 3, birthDate: '1992-03-05' }),
      ],
      2026,
      SCOPE,
    )

    expect(counts).toHaveLength(12)
    expect(counts[0]).toBe(2)
    expect(counts[1]).toBe(0)
    expect(counts[2]).toBe(1)
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(3)
  })
})

describe('birthdayDaysByMonth', () => {
  it('should_mark_the_days_that_have_events', () => {
    const days = birthdayDaysByMonth(
      [account({ id: 1, birthDate: '1990-03-05' })],
      2026,
      SCOPE,
    )

    expect(days).toHaveLength(12)
    expect(days[2].has(5)).toBe(true)
    expect(days[0].size).toBe(0)
  })

  it('should_place_february_29_on_the_28th_in_a_common_year', () => {
    const days = birthdayDaysByMonth(
      [account({ id: 1, birthDate: '2000-02-29' })],
      2026,
      SCOPE,
    )

    expect(days[1].has(28)).toBe(true)
  })
})

describe('birthdayTimeline', () => {
  it('should_order_events_from_recent_past_to_upcoming', () => {
    const timeline = birthdayTimeline(
      [
        account({ id: 1, fullName: 'Через неделю', birthDate: '1990-07-23' }),
        account({ id: 2, fullName: 'Сегодня', birthDate: '1985-07-16' }),
        account({ id: 3, fullName: 'Неделю назад', birthDate: '1992-07-09' }),
      ],
      SCOPE,
    )

    expect(timeline.map((event) => event.account.fullName)).toEqual([
      'Неделю назад',
      'Сегодня',
      'Через неделю',
    ])
    expect(timeline.map((event) => event.daysUntil)).toEqual([-7, 0, 7])
  })

  it('should_show_a_long_past_birthday_as_next_year_occurrence', () => {
    // 1 марта прошло почти пять месяцев назад — как «138 дней назад» такая
    // карточка бесполезна, интересно следующее наступление.
    const [event] = birthdayTimeline(
      [account({ id: 1, birthDate: '1990-03-01' })],
      SCOPE,
    )

    expect(event.date).toEqual({ year: 2027, month: 3, day: 1 })
    expect(event.daysUntil).toBeGreaterThan(0)
    expect(event.turningAge).toBe(37)
  })

  it('should_give_the_age_the_person_turns_on_that_occurrence', () => {
    const [event] = birthdayTimeline(
      [account({ id: 1, birthDate: '1990-07-23' })],
      SCOPE,
    )

    expect(event.turningAge).toBe(36)
  })

  it('should_move_february_29_to_the_28th_in_a_non_leap_year', () => {
    const [event] = birthdayTimeline(
      [account({ id: 1, birthDate: '2000-02-29' })],
      SCOPE,
    )

    // 2027-й не високосный: карточка встаёт на 28 февраля.
    expect(event.date).toEqual({ year: 2027, month: 2, day: 28 })
  })

  it('should_skip_other_pssi_inactive_and_undated_accounts', () => {
    const timeline = birthdayTimeline(
      [
        account({ id: 1, pssiName: 'Ошский ПССИ', birthDate: '1990-07-20' }),
        account({ id: 2, isActive: false, birthDate: '1990-07-20' }),
        account({ id: 3, birthDate: null }),
      ],
      SCOPE,
    )

    expect(timeline).toEqual([])
  })

  it('should_break_ties_by_name_so_the_order_is_stable', () => {
    const timeline = birthdayTimeline(
      [
        account({ id: 1, fullName: 'Ямаев', birthDate: '1990-07-20' }),
        account({ id: 2, fullName: 'Абдиев', birthDate: '1991-07-20' }),
      ],
      SCOPE,
    )

    expect(timeline.map((event) => event.account.fullName)).toEqual([
      'Абдиев',
      'Ямаев',
    ])
  })
})
