import { describe, expect, it } from 'vitest'
import { dropIndex, reorderRow } from './row-order'

describe('dropIndex', () => {
  // Центры соседей по ряду (без перетаскиваемого), слева направо.
  const centers = [100, 400, 700]

  it('should_put_the_block_first_left_of_every_neighbour', () => {
    expect(dropIndex(centers, 20)).toBe(0)
  })

  it('should_put_the_block_between_the_neighbours_it_lands_between', () => {
    expect(dropIndex(centers, 450)).toBe(2)
  })

  it('should_put_the_block_last_right_of_every_neighbour', () => {
    expect(dropIndex(centers, 900)).toBe(3)
  })
})

describe('reorderRow', () => {
  const row = [{ id: 2 }, { id: 3 }, { id: 6 }]

  it('should_move_the_last_block_to_the_front', () => {
    expect(reorderRow(row, 6, 0).map((unit) => unit.id)).toEqual([6, 2, 3])
  })

  it('should_move_the_first_block_to_the_end', () => {
    expect(reorderRow(row, 2, 2).map((unit) => unit.id)).toEqual([3, 6, 2])
  })

  it('should_keep_the_row_when_the_block_is_not_in_it', () => {
    expect(reorderRow(row, 99, 0)).toEqual(row)
  })
})
