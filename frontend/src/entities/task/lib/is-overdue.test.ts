import { describe, expect, it } from 'vitest'
import { fromDateInputValue, toDateInputValue } from './deadline'
import { isOverdue } from './is-overdue'

const PAST = '2020-01-01T00:00:00.000Z'
const FUTURE = '2999-01-01T00:00:00.000Z'

function dayOffsetFromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return fromDateInputValue(toDateInputValue(date.toISOString()))
}

describe('isOverdue', () => {
  it('should_be_true_for_a_passed_deadline_on_an_open_task', () => {
    expect(isOverdue({ deadline: PAST, status: 'В работе' })).toBe(true)
  })

  it('should_be_false_when_the_deadline_is_ahead', () => {
    expect(isOverdue({ deadline: FUTURE, status: 'Новое' })).toBe(false)
  })

  it('should_be_false_without_a_deadline', () => {
    expect(isOverdue({ deadline: null, status: 'Новое' })).toBe(false)
  })

  it('should_be_false_once_accepted_even_if_late', () => {
    expect(isOverdue({ deadline: PAST, status: 'Принято' })).toBe(false)
  })

  it('should_not_be_overdue_during_the_day_it_is_due', () => {
    // A date input picks a day, not an instant. Storing its UTC midnight would
    // flag the task overdue from the very start of the day it is actually due.
    expect(isOverdue({ deadline: dayOffsetFromToday(0), status: 'Новое' })).toBe(
      false,
    )
  })

  it('should_be_overdue_once_the_due_day_has_passed', () => {
    expect(
      isOverdue({ deadline: dayOffsetFromToday(-1), status: 'Новое' }),
    ).toBe(true)
  })
})
