import { describe, expect, it } from 'vitest'
import { layoutTree, SPACING, ZERO_INSET } from './layout'

/** Директор → (Зам, Кадры); у зама один подчинённый. */
const CHILDREN = new Map<number, number[]>([
  [1, [2, 3]],
  [2, [4]],
])
const childrenOf = (id: number): readonly number[] => CHILDREN.get(id) ?? []

const sizes = (over: Partial<Record<number, [number, number]>> = {}) =>
  new Map(
    [1, 2, 3, 4].map((id) => {
      const [width, height] = over[id] ?? [320, 60]
      return [id, { width, height }] as const
    }),
  )

describe('layoutTree', () => {
  it('should_put_the_parent_halfway_between_the_first_and_last_child', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes())
    const director = boxes.get(1)!
    const first = boxes.get(2)!
    const last = boxes.get(3)!

    const middle = (box: { y: number; height: number }) => box.y + box.height / 2
    expect(middle(director)).toBeCloseTo((middle(first) + middle(last)) / 2)
  })

  it('should_keep_the_sibling_gap_between_card_edges', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes({ 2: [320, 100] }))
    const first = boxes.get(2)!
    const last = boxes.get(3)!

    expect(last.y - (first.y + first.height)).toBeCloseTo(SPACING.sibling)
  })

  // Половины крайних карточек — то, на сколько середина крайней карточки
  // отстоит от края дерева. Их читают границы панорамы.
  it('should_report_half_sizes_of_the_edge_cards', () => {
    const { inset } = layoutTree(
      [1],
      childrenOf,
      sizes({ 1: [300, 60], 2: [320, 80], 3: [320, 40], 4: [340, 50] }),
    )

    // Слева — директор, он один в первом столбце; справа — менеджер, самый
    // дальний; сверху — зам (первый ребёнок); снизу — кадры.
    expect(inset).toEqual({ left: 150, right: 170, top: 40, bottom: 20 })
  })

  it('should_report_zero_insets_for_an_empty_tree', () => {
    expect(layoutTree([], childrenOf, sizes()).inset).toEqual(ZERO_INSET)
  })
})
