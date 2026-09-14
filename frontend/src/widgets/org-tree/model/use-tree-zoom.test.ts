import { describe, expect, it } from 'vitest'
import { ZoomTransform } from 'd3-zoom'
import {
  keepInView,
  shiftToReveal,
  VIEW_MARGIN_PX,
  type Extent,
} from './use-tree-zoom'

/** Окно 1000 × 600 — координаты внутри полотна, а не на странице. */
const WINDOW: Extent = [
  [0, 0],
  [1000, 600],
]
const at = (x: number, y: number, k = 1): ZoomTransform => new ZoomTransform(k, x, y)
const world = (width: number, height: number): Extent => [
  [0, 0],
  [width, height],
]
/** Где оказались левый верхний и правый нижний углы дерева. */
const corners = (
  transform: ZoomTransform,
  size: Extent,
): [number, number, number, number] => [
  transform.applyX(size[0][0]),
  transform.applyY(size[0][1]),
  transform.applyX(size[1][0]),
  transform.applyY(size[1][1]),
]

describe('keepInView', () => {
  describe('дерево больше окна', () => {
    const big = world(3000, 2000)

    it('should_leave_the_transform_alone_when_the_window_is_over_the_tree', () => {
      const view = at(-500, -300)

      expect(keepInView(view, WINDOW, big)).toBe(view)
    })

    // Тянут вправо — уезжает левый край дерева; за него полотно не пускают.
    it('should_stop_at_the_near_edge_when_dragged_past_the_start', () => {
      const [x] = corners(keepInView(at(400, 50), WINDOW, big), big)

      expect(x).toBe(VIEW_MARGIN_PX)
    })

    it('should_stop_at_the_far_edge_when_dragged_past_the_end', () => {
      const [, , right, bottom] = corners(
        keepInView(at(-2600, -1700), WINDOW, big),
        big,
      )

      expect(right).toBe(1000 - VIEW_MARGIN_PX)
      expect(bottom).toBe(600 - VIEW_MARGIN_PX)
    })

    // Дерево больше окна только пока не отдалили: на четверти те же 3000 × 2000
    // рисуются как 750 × 500 и в окно помещаются — значит, и держать их надо
    // внутри, а не краями наружу.
    it('should_bound_by_the_drawn_size_not_the_layout_size', () => {
      const shrunk = keepInView(at(900, 500, 0.25), WINDOW, big)
      const [x, y, right, bottom] = corners(shrunk, big)

      expect(right).toBe(1000 - VIEW_MARGIN_PX)
      expect(bottom).toBe(600 - VIEW_MARGIN_PX)
      expect(right - x).toBe(3000 * 0.25)
      expect(bottom - y).toBe(2000 * 0.25)
    })
  })

  describe('дерево меньше окна', () => {
    const small = world(400, 200)

    it('should_leave_the_transform_alone_when_the_tree_is_inside', () => {
      const view = at(100, 100)

      expect(keepInView(view, WINDOW, small)).toBe(view)
    })

    it('should_pull_the_tree_back_when_it_goes_past_the_far_edge', () => {
      const [, , right, bottom] = corners(
        keepInView(at(5000, 4000), WINDOW, small),
        small,
      )

      expect(right).toBe(1000 - VIEW_MARGIN_PX)
      expect(bottom).toBe(600 - VIEW_MARGIN_PX)
    })

    it('should_push_the_tree_back_when_it_goes_past_the_near_edge', () => {
      const [x, y] = corners(keepInView(at(-5000, -4000), WINDOW, small), small)

      expect(x).toBe(VIEW_MARGIN_PX)
      expect(y).toBe(VIEW_MARGIN_PX)
    })

    // Прижимается к ближайшей границе, а не встаёт по центру: центрирование
    // двигало бы и тот узел, который движение обязано держать на месте.
    it('should_not_center_a_tree_that_is_already_inside', () => {
      const [x] = corners(keepInView(at(VIEW_MARGIN_PX, 100), WINDOW, small), small)

      expect(x).toBe(VIEW_MARGIN_PX)
    })
  })
})

describe('shiftToReveal', () => {
  const window = { width: 1000, height: 600 }

  it('should_ask_for_nothing_when_the_rect_is_already_visible', () => {
    const rect = { left: 100, top: 100, right: 300, bottom: 200 }

    expect(shiftToReveal(rect, window)).toEqual({ x: 0, y: 0 })
  })

  it('should_bring_a_rect_past_the_far_edge_into_view', () => {
    const shift = shiftToReveal(
      { left: 900, top: 550, right: 1100, bottom: 700 },
      window,
    )

    expect(shift).toEqual({ x: -124, y: -124 })
  })

  it('should_bring_a_rect_past_the_near_edge_into_view', () => {
    const shift = shiftToReveal(
      { left: -50, top: -30, right: 150, bottom: 70 },
      window,
    )

    expect(shift).toEqual({ x: 74, y: 54 })
  })

  // Карточка шире окна не поместится никак — показываем её начало.
  it('should_show_the_start_of_a_rect_that_is_larger_than_the_window', () => {
    const shift = shiftToReveal(
      { left: -100, top: 0, right: 2000, bottom: 100 },
      window,
    )

    expect(shift.x).toBe(124)
  })
})
