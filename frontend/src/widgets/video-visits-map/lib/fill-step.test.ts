import { describe, expect, it } from 'vitest'
import { fillRanges, fillStep } from './fill-step'

describe('fillStep', () => {
  it('should_give_the_neutral_step_to_a_region_without_visits', () => {
    expect(fillStep(0, 40)).toBe(0)
    expect(fillStep(0, 0)).toBe(0)
  })

  it('should_give_the_top_step_to_the_busiest_region', () => {
    expect(fillStep(40, 40)).toBe(5)
  })

  it('should_spread_counts_over_five_steps', () => {
    expect(fillStep(1, 40)).toBe(1)
    expect(fillStep(8, 40)).toBe(1)
    expect(fillStep(9, 40)).toBe(2)
    expect(fillStep(24, 40)).toBe(3)
    expect(fillStep(33, 40)).toBe(5)
  })
})

describe('fillRanges', () => {
  it('should_cover_one_to_max_without_gaps', () => {
    expect(fillRanges(40)).toEqual([
      { step: 1, from: 1, to: 8 },
      { step: 2, from: 9, to: 16 },
      { step: 3, from: 17, to: 24 },
      { step: 4, from: 25, to: 32 },
      { step: 5, from: 33, to: 40 },
    ])
  })

  // При малом максимуме часть ступеней пуста — в легенде их нет, а каждое
  // число попадает ровно в ту ступень, которой его красит `fillStep`.
  it('should_skip_empty_steps_and_agree_with_fill_step', () => {
    const ranges = fillRanges(2)
    expect(ranges).toEqual([
      { step: 3, from: 1, to: 1 },
      { step: 5, from: 2, to: 2 },
    ])
    for (const range of ranges) {
      for (let count = range.from; count <= range.to; count += 1) {
        expect(fillStep(count, 2)).toBe(range.step)
      }
    }
  })

  it('should_be_empty_for_a_day_without_visits', () => {
    expect(fillRanges(0)).toEqual([])
  })
})
