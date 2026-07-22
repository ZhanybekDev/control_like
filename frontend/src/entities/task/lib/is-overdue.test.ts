import { describe, expect, it } from 'vitest'
import { isOverdue } from './is-overdue'

const PAST = '2020-01-01T00:00:00.000Z'
const FUTURE = '2999-01-01T00:00:00.000Z'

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
})
