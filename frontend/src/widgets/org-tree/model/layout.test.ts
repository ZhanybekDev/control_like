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
  // Сверху вниз: директор наверху, подчинённые рядом под ним.
  it('should_put_children_in_a_row_below_the_parent', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes())
    const director = boxes.get(1)!
    const first = boxes.get(2)!
    const last = boxes.get(3)!
    const grandchild = boxes.get(4)!

    expect(director.y).toBe(0)
    expect(first.y).toBe(director.height + SPACING.level)
    expect(last.y).toBe(first.y)
    expect(grandchild.y).toBe(first.y + first.height + SPACING.level)
  })

  it('should_put_the_parent_halfway_between_the_first_and_last_child', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes())
    const director = boxes.get(1)!
    const first = boxes.get(2)!
    const last = boxes.get(3)!

    const middle = (box: { x: number; width: number }) => box.x + box.width / 2
    expect(middle(director)).toBeCloseTo((middle(first) + middle(last)) / 2)
  })

  it('should_keep_the_sibling_gap_between_card_edges', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes({ 2: [400, 60] }))
    const first = boxes.get(2)!
    const last = boxes.get(3)!

    expect(last.x - (first.x + first.width)).toBeCloseTo(SPACING.sibling)
  })

  // Ряд стоит по самой высокой карточке: у второго уровня перекладина к детям
  // на одной высоте, сколько бы метрик ни было у соседа.
  it('should_size_a_row_by_its_tallest_card', () => {
    const { boxes, height } = layoutTree(
      [1],
      childrenOf,
      sizes({ 2: [320, 60], 3: [320, 120] }),
    )

    expect(boxes.get(4)!.y).toBe(60 + SPACING.level + 120 + SPACING.level)
    expect(height).toBe(boxes.get(4)!.y + 60)
  })

  // Половины крайних карточек — то, на сколько середина крайней карточки
  // отстоит от края дерева. Их читают границы панорамы.
  it('should_report_half_sizes_of_the_edge_cards', () => {
    const { inset } = layoutTree(
      [1],
      childrenOf,
      sizes({ 1: [300, 60], 2: [320, 80], 3: [340, 40], 4: [300, 50] }),
    )

    // Сверху — директор, он один в первом ряду; снизу — подчинённый зама,
    // самый нижний; слева — зам (первый ребёнок); справа — кадры.
    expect(inset).toEqual({ left: 160, right: 170, top: 30, bottom: 25 })
  })

  it('should_report_zero_insets_for_an_empty_tree', () => {
    expect(layoutTree([], childrenOf, sizes()).inset).toEqual(ZERO_INSET)
  })
})
