import { describe, expect, it } from 'vitest'
import { ZoomTransform } from 'd3-zoom'
import type { Box } from './layout'
import { revealBranch } from './use-tree-layout'
import { VIEW_MARGIN_PX } from './use-tree-zoom'

const VIEWPORT = { width: 1000, height: 600 }
const box = (x: number, y: number, width = 200, height = 100): Box => ({
  x,
  y,
  width,
  height,
})
const at = (x: number, y: number, k = 1): ZoomTransform =>
  new ZoomTransform(k, x, y)

describe('revealBranch', () => {
  it('should_leave_the_view_alone_without_children', () => {
    const view = at(10, 20)
    expect(revealBranch(view, box(0, 0), [], VIEWPORT)).toBe(view)
  })

  it('should_leave_the_view_alone_when_the_branch_is_already_visible', () => {
    const view = at(100, 100)
    const children = [box(300, 0), box(300, 200)]
    expect(revealBranch(view, box(0, 100), children, VIEWPORT)).toBe(view)
  })

  // Колонка детей за правым краем: сдвиг влево ровно на выступ.
  it('should_pull_the_children_column_into_view_from_the_right', () => {
    const view = at(500, 100)
    const children = [box(300, 100)]
    const next = revealBranch(view, box(0, 100), children, VIEWPORT)

    expect(next.applyX(500)).toBe(VIEWPORT.width - VIEW_MARGIN_PX)
    expect(next.y).toBe(view.y)
  })

  // Узел обязан остаться в окне: колонка шире окна показывается с него.
  it('should_keep_the_node_on_screen_when_the_column_is_wider_than_the_window', () => {
    const view = at(100, 100)
    const children = [box(300, 100, 900)]
    const next = revealBranch(view, box(0, 100), children, VIEWPORT)

    expect(next.applyX(0)).toBe(VIEW_MARGIN_PX)
  })

  // Дети ушли под нижний край: сдвиг вверх ровно на выступ.
  it('should_pull_the_children_into_view_from_below', () => {
    const view = at(100, 400)
    const children = [box(300, 0), box(300, 200)]
    const next = revealBranch(view, box(0, 100), children, VIEWPORT)

    expect(next.applyY(300)).toBe(VIEWPORT.height - VIEW_MARGIN_PX)
    expect(next.x).toBe(view.x)
  })

  // Столбец детей выше окна: середина узла — в середину окна, детей видно
  // поровну сверху и снизу.
  it('should_center_the_node_when_the_children_do_not_fit_vertically', () => {
    const view = at(100, 500)
    const anchor = box(0, 400)
    const children = [box(300, 0), box(300, 400), box(300, 800)]
    const next = revealBranch(view, anchor, children, VIEWPORT)

    expect(next.applyY(450)).toBe(VIEWPORT.height / 2)
  })

  it('should_measure_the_overflow_in_screen_pixels_at_any_scale', () => {
    const view = at(500, 100, 0.5)
    const children = [box(1200, 100)]
    const next = revealBranch(view, box(0, 100), children, VIEWPORT)

    expect(next.k).toBe(0.5)
    expect(next.applyX(1400)).toBe(VIEWPORT.width - VIEW_MARGIN_PX)
  })
})
