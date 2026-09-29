import { describe, expect, it } from 'vitest'
import { unacceptedCount } from './unaccepted-count'

describe('unacceptedCount', () => {
  it('should_count_everything_not_yet_accepted_whatever_its_progress', () => {
    expect(
      unacceptedCount([
        { status: 'Новое' },
        { status: 'В работе' },
        { status: 'Принято' },
      ]),
    ).toBe(2)
  })

  it('should_be_zero_for_an_empty_board', () => {
    expect(unacceptedCount([])).toBe(0)
  })
})
