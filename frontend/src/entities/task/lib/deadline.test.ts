import { describe, expect, it } from 'vitest'
import { fromDateInputValue, toDateInputValue } from './deadline'

describe('deadline conversion', () => {
  it('should_round_trip_a_chosen_day_in_local_time', () => {
    // The round trip must survive any timezone: converting to an instant and
    // back has to yield the same calendar day the user picked.
    expect(toDateInputValue(fromDateInputValue('2026-08-01'))).toBe('2026-08-01')
  })

  it('should_place_the_deadline_at_the_end_of_the_chosen_day', () => {
    const instant = new Date(fromDateInputValue('2026-08-01'))
    expect(instant.getHours()).toBe(23)
    expect(instant.getMinutes()).toBe(59)
    expect(instant.getDate()).toBe(1)
  })

  it('should_render_an_empty_input_for_a_task_without_a_deadline', () => {
    expect(toDateInputValue(null)).toBe('')
  })
})
