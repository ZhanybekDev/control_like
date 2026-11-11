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

  // Листья одного родителя — столбиком посередине ряда, ветки — в ряд по
  // бокам: как отделы директора между двумя замами на схеме структуры.
  it('should_stack_leaves_in_the_middle_of_the_row', () => {
    // Директор → (Зам1 → Отдел1), Кадры, Бухгалтерия, (Зам2 → Отдел2).
    const children = new Map<number, number[]>([
      [1, [2, 3, 4, 5]],
      [2, [6]],
      [5, [7]],
    ])
    const of = (id: number): readonly number[] => children.get(id) ?? []
    const all = new Map(
      [1, 2, 3, 4, 5, 6, 7].map((id) => [id, { width: 200, height: 60 }] as const),
    )
    const { boxes, links } = layoutTree([1], of, all, {
      isLeaf: (id) => of(id).length === 0,
    })
    const box = (id: number) => boxes.get(id)!

    // Кадры и бухгалтерия — один над другим, на одной вертикали.
    expect(box(3).x).toBe(box(4).x)
    expect(box(4).y).toBe(box(3).y + 60 + SPACING.stack)
    // Столбик — между замами.
    expect(box(2).x).toBeLessThan(box(3).x)
    expect(box(5).x).toBeGreaterThan(box(3).x)
    // От директора — три линии: к двум замам и одна к столбику.
    const fromDirector = links.find(
      (link) => link.from.y === box(1).y + box(1).height,
    )!
    expect(fromDirector.to).toHaveLength(3)
    expect(fromDirector.to.map((point) => point.y)).toEqual([
      box(2).y,
      box(3).y,
      box(5).y,
    ])
  })

  it('should_keep_every_child_in_a_row_without_stacking', () => {
    const { boxes } = layoutTree([1], childrenOf, sizes())

    expect(boxes.get(2)!.y).toBe(boxes.get(3)!.y)
  })

  it('should_report_zero_insets_for_an_empty_tree', () => {
    expect(layoutTree([], childrenOf, sizes()).inset).toEqual(ZERO_INSET)
  })
})
