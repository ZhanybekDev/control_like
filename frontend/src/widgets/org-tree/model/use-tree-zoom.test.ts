import { describe, expect, it } from 'vitest'
import { ZoomTransform } from 'd3-zoom'
import {
  keepInView,
  shiftToReveal,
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
  const CENTER_X = 500
  const CENTER_Y = 300

  describe('дерево больше окна', () => {
    const big = world(3000, 2000)

    it('should_leave_the_transform_alone_when_the_window_is_over_the_tree', () => {
      const view = at(-500, -300)

      expect(keepInView(view, WINDOW, big)).toBe(view)
    })

    // Тянут вправо — уезжает левый край дерева. Ему можно дойти до середины
    // окна: так директор встаёт в центр экрана, — но не дальше.
    it('should_stop_the_near_edge_at_the_window_center', () => {
      const [x, y] = corners(keepInView(at(900, 500), WINDOW, big), big)

      expect(x).toBe(CENTER_X)
      expect(y).toBe(CENTER_Y)
    })

    it('should_let_the_near_edge_reach_the_center_untouched', () => {
      const view = at(CENTER_X, CENTER_Y)

      expect(keepInView(view, WINDOW, big)).toBe(view)
    })

    // Тянут влево — уезжает правый край: самая дальняя колонка доезжает до
    // середины и там останавливается.
    it('should_stop_the_far_edge_at_the_window_center', () => {
      const [, , right, bottom] = corners(
        keepInView(at(-2900, -1900), WINDOW, big),
        big,
      )

      expect(right).toBe(CENTER_X)
      expect(bottom).toBe(CENTER_Y)
    })

    // Границы считаются по нарисованному размеру: на четверти те же
    // 3000 × 2000 рисуются как 750 × 500, и до середины доезжает правый край
    // именно этих 750.
    it('should_bound_by_the_drawn_size_not_the_layout_size', () => {
      const shrunk = keepInView(at(-700, -400, 0.25), WINDOW, big)
      const [x, y, right, bottom] = corners(shrunk, big)

      expect(right).toBe(CENTER_X)
      expect(bottom).toBe(CENTER_Y)
      expect(right - x).toBe(3000 * 0.25)
      expect(bottom - y).toBe(2000 * 0.25)
    })
  })

  describe('дерево меньше окна', () => {
    const small = world(400, 200)

    it('should_leave_the_transform_alone_when_the_tree_covers_the_center', () => {
      const view = at(400, 250)

      expect(keepInView(view, WINDOW, small)).toBe(view)
    })

    it('should_pull_the_tree_back_when_it_leaves_past_the_far_side', () => {
      const [x, y] = corners(keepInView(at(5000, 4000), WINDOW, small), small)

      expect(x).toBe(CENTER_X)
      expect(y).toBe(CENTER_Y)
    })

    it('should_push_the_tree_back_when_it_leaves_past_the_near_side', () => {
      const [, , right, bottom] = corners(
        keepInView(at(-5000, -4000), WINDOW, small),
        small,
      )

      expect(right).toBe(CENTER_X)
      expect(bottom).toBe(CENTER_Y)
    })

    // Притягивается к середине ровно настолько, чтобы её накрыть, а не встаёт
    // по центру: центрирование двигало бы и тот узел, который движение
    // обязано держать на месте.
    it('should_not_center_a_tree_that_already_covers_the_center', () => {
      const [x] = corners(keepInView(at(CENTER_X - 10, 250), WINDOW, small), small)

      expect(x).toBe(CENTER_X - 10)
    })
  })

  // До середины окна доезжает СЕРЕДИНА крайней карточки, а не край дерева:
  // половины крайних карточек приходят от раскладки.
  describe('половины крайних карточек', () => {
    const big = world(3000, 2000)
    const inset = { left: 160, top: 40, right: 100, bottom: 30 }

    it('should_let_the_first_card_center_reach_the_window_center', () => {
      const [x, y] = corners(keepInView(at(900, 500), WINDOW, big, inset), big)

      expect(x).toBe(CENTER_X - inset.left)
      expect(y).toBe(CENTER_Y - inset.top)
    })

    it('should_let_the_last_card_center_reach_the_window_center', () => {
      const [, , right, bottom] = corners(
        keepInView(at(-2900, -1900), WINDOW, big, inset),
        big,
      )

      expect(right).toBe(CENTER_X + inset.right)
      expect(bottom).toBe(CENTER_Y + inset.bottom)
    })

    // Половины — в координатах дерева, и на четверти масштаба они вчетверо
    // меньше на экране.
    it('should_scale_the_halves_with_the_tree', () => {
      const [x] = corners(keepInView(at(900, 0, 0.25), WINDOW, big, inset), big)

      expect(x).toBe(CENTER_X - inset.left * 0.25)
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
