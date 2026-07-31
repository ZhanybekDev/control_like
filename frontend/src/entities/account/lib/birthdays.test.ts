import { describe, expect, it } from 'vitest'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '../model/types'
import {
  birthdayCountsByMonth,
  birthdayDaysByMonth,
  birthdaysByDay,
  todayInAppZone,
  turningAge,
  upcomingBirthdays,
} from './birthdays'

function account(overrides: Partial<Account> & { id: number }): Account {
  return {
    username: `user${overrides.id}`,
    fullName: null,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    position: null,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    phone: '+996700000000',
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

const JULY_16 = { year: 2026, month: 7, day: 16 }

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
      JULY_16,
    )

    expect(result.get('06-15')).toHaveLength(2)
    expect(result.get('01-02')).toHaveLength(1)
  })

  it('should_compute_turning_age_for_the_requested_year', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '1990-06-15' })],
      2026,
      JULY_16,
    )

    expect(result.get('06-15')?.[0].turningAge).toBe(36)
  })

  it('should_show_february_29_on_the_28th_in_a_common_year', () => {
    const accounts = [account({ id: 1, birthDate: '2000-02-29' })]

    expect(birthdaysByDay(accounts, 2026, JULY_16).has('02-28')).toBe(true)
    expect(birthdaysByDay(accounts, 2028, JULY_16).has('02-29')).toBe(true)
  })

  // Календарь ведётся только по центральному аппарату — региональные ПССИ
  // в него не попадают.
  it('should_exclude_accounts_from_other_units', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: '1990-06-15', pssiName: 'ПССИ Ош' }),
        account({ id: 2, birthDate: '1991-06-15', pssiName: 'ПССИ Нарын' }),
      ],
      2026,
      JULY_16,
    )

    expect(result.size).toBe(0)
  })

  it('should_keep_only_central_office_people_when_units_are_mixed', () => {
    const result = birthdaysByDay(
      [
        account({ id: 1, birthDate: '1990-06-15', pssiName: 'ПССИ Ош' }),
        account({ id: 2, birthDate: '1991-06-15' }),
      ],
      2026,
      JULY_16,
    )

    expect(result.get('06-15')?.map((event) => event.account.id)).toEqual([2])
  })

  it('should_exclude_deactivated_accounts', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '1990-06-15', isActive: false })],
      2026,
      JULY_16,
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
      JULY_16,
    )

    expect(result.size).toBe(0)
  })

  // Формально валидная дата из будущего — типичная опечатка в <input type="date">.
  // Без отсечки в панели появилось бы «исполняется −24».
  it('should_exclude_a_birth_year_in_the_future', () => {
    const result = birthdaysByDay(
      [account({ id: 1, birthDate: '2050-01-01' })],
      2026,
      JULY_16,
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
      JULY_16,
    )

    expect(result.get('06-15')?.map((event) => event.account.id)).toEqual([
      3, 2, 1,
    ])
  })
})

describe('upcomingBirthdays', () => {
  it('should_sort_by_days_until_and_respect_the_limit', () => {
    const result = upcomingBirthdays(
      [
        account({ id: 1, birthDate: '1990-08-01' }),
        account({ id: 2, birthDate: '1990-07-20' }),
        account({ id: 3, birthDate: '1990-09-10' }),
      ],
      JULY_16,
      2,
    )

    expect(result.map((event) => event.account.id)).toEqual([2, 1])
    expect(result[0].daysUntil).toBe(4)
  })

  it('should_report_zero_days_for_a_birthday_today', () => {
    const result = upcomingBirthdays(
      [account({ id: 1, birthDate: '1990-07-16' })],
      JULY_16,
      5,
    )

    expect(result[0].daysUntil).toBe(0)
  })

  // Главный тихий баг: в конце декабря январские дни рождения принадлежат уже
  // следующему году, и возраст должен считаться от него.
  it('should_wrap_into_next_year_and_age_from_that_year', () => {
    const result = upcomingBirthdays(
      [account({ id: 1, birthDate: '1990-01-05' })],
      { year: 2026, month: 12, day: 30 },
      5,
    )

    expect(result[0].daysUntil).toBe(6)
    expect(result[0].turningAge).toBe(37)
  })

  it('should_exclude_other_units_deactivated_and_unusable_dates', () => {
    const result = upcomingBirthdays(
      [
        account({ id: 1, birthDate: '1990-08-01', isActive: false }),
        account({ id: 2, birthDate: null }),
        account({ id: 3, birthDate: '2050-08-01' }),
        account({ id: 4, birthDate: '1990-08-02', pssiName: 'ПССИ Ош' }),
      ],
      JULY_16,
      5,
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
      JULY_16,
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
      JULY_16,
    )

    expect(days).toHaveLength(12)
    expect(days[2].has(5)).toBe(true)
    expect(days[0].size).toBe(0)
  })

  it('should_place_february_29_on_the_28th_in_a_common_year', () => {
    const days = birthdayDaysByMonth(
      [account({ id: 1, birthDate: '2000-02-29' })],
      2026,
      JULY_16,
    )

    expect(days[1].has(28)).toBe(true)
  })
})
