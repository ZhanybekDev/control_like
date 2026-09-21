import { describe, expect, it } from 'vitest'
import type { OrgNode } from '@/entities/org'
import { forbiddenParentsFor } from './forbidden-parents'

const position = (id: number, parentId: number | null): OrgNode => ({
  id,
  parentId,
  title: `Должность ${id}`,
  pssiName: 'Бишкек',
  childCount: 0,
  holder: null,
})

describe('forbiddenParentsFor', () => {
  // 1 → 2 → 3, и отдельно 4 → 5.
  const nodes = [
    position(1, null),
    position(2, 1),
    position(3, 2),
    position(4, null),
    position(5, 4),
  ]

  it('should_block_the_position_itself_and_its_whole_subtree', () => {
    expect([...forbiddenParentsFor(1, nodes)].sort()).toEqual([1, 2, 3])
  })

  it('should_leave_other_branches_available', () => {
    const blocked = forbiddenParentsFor(2, nodes)
    expect(blocked.has(4)).toBe(false)
    expect(blocked.has(5)).toBe(false)
    expect(blocked.has(1)).toBe(false)
  })

  it('should_block_only_itself_for_a_leaf', () => {
    expect([...forbiddenParentsFor(3, nodes)]).toEqual([3])
  })

  // Кольцо в данных — испорченная база, а не повод зависнуть на странице.
  it('should_terminate_on_a_cycle_in_the_data', () => {
    const ring = [position(1, 2), position(2, 1)]
    expect([...forbiddenParentsFor(1, ring)].sort()).toEqual([1, 2])
  })
})
