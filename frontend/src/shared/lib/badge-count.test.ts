import { describe, expect, it } from 'vitest'
import { badgeCount } from './badge-count'

describe('badgeCount', () => {
  it('should_show_the_exact_number_up_to_the_cap', () => {
    expect(badgeCount(1)).toBe('1')
    expect(badgeCount(99)).toBe('99')
  })

  it('should_cap_a_bigger_number', () => {
    expect(badgeCount(100)).toBe('99+')
    expect(badgeCount(3031)).toBe('99+')
  })
})
