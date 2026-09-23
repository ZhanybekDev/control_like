import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_THRESHOLDS, progressOf, statusOf } from './status'

const THRESHOLDS = { warning: 0.85, danger: 0.6 }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('statusOf', () => {
  it('should_say_ok_when_the_share_reaches_the_warning_threshold', () => {
    expect(statusOf({ done: 34, total: 40 }, THRESHOLDS)).toBe('ok')
  })

  it('should_warn_below_the_warning_threshold', () => {
    expect(statusOf({ done: 30, total: 40 }, THRESHOLDS)).toBe('warning')
  })

  it('should_alarm_below_the_danger_threshold', () => {
    expect(statusOf({ done: 4, total: 10 }, THRESHOLDS)).toBe('danger')
  })

  // Граница включающая: ровно 85% — это уже «в порядке», иначе цель,
  // выставленная как порог, оказалась бы недостижимой.
  it('should_treat_a_share_exactly_on_the_threshold_as_reached', () => {
    expect(statusOf({ done: 85, total: 100 }, THRESHOLDS)).toBe('ok')
    expect(statusOf({ done: 60, total: 100 }, THRESHOLDS)).toBe('warning')
  })

  // Метрик нет — это не «всё хорошо», а «мерить нечего».
  it.each([null, undefined])('should_stay_neutral_when_metrics_are_%p', (metrics) => {
    expect(statusOf(metrics, THRESHOLDS)).toBe('neutral')
  })

  // Зелёный узел без единой задачи врал бы ровно про то, ради чего открывают экран.
  it('should_stay_neutral_when_there_is_nothing_to_close', () => {
    expect(statusOf({ done: 0, total: 0 }, THRESHOLDS)).toBe('neutral')
  })

  it('should_alarm_when_nothing_of_something_is_closed', () => {
    expect(statusOf({ done: 0, total: 7 }, THRESHOLDS)).toBe('danger')
  })

  it('should_use_its_own_thresholds_when_none_are_given', () => {
    expect(statusOf({ done: 9, total: 10 })).toBe('ok')
    expect(statusOf({ done: 6, total: 10 })).toBe('warning')
    expect(statusOf({ done: 4, total: 10 })).toBe('danger')
    expect(DEFAULT_THRESHOLDS.danger).toBeLessThan(DEFAULT_THRESHOLDS.warning)
  })

  it('should_warn_in_development_when_the_thresholds_are_swapped', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    statusOf({ done: 5, total: 10 }, { warning: 0.5, danger: 0.9 })

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('Порог опасности')
  })
})

describe('progressOf', () => {
  it('should_round_the_share_to_whole_percent', () => {
    expect(progressOf({ done: 34, total: 40 })).toBe(85)
    expect(progressOf({ done: 1, total: 3 })).toBe(33)
  })

  // `null`, а не ноль: полоса в ноль процентов означала бы «ничего не сделано»,
  // а здесь нечего было делать.
  it.each([null, undefined, { done: 0, total: 0 }])(
    'should_return_null_when_there_is_nothing_to_measure_(%p)',
    (metrics) => {
      expect(progressOf(metrics)).toBeNull()
    },
  )
})
