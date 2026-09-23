import { describe, expect, it } from 'vitest'
import { ZoomTransform } from 'd3-zoom'
import type { Box } from './layout'
import { centerBranch } from './use-tree-layout'

const VIEWPORT = { width: 1000, height: 600 }
const box = (x: number, y: number, width = 200, height = 100): Box => ({
  x,
  y,
  width,
  height,
})
const at = (x: number, y: number, k = 1): ZoomTransform =>
  new ZoomTransform(k, x, y)

describe('centerBranch', () => {
  it('should_leave_the_view_alone_without_children', () => {
    const view = at(10, 20)
    expect(centerBranch(view, [], VIEWPORT)).toBe(view)
  })

  // Единственный ребёнок — серединой в середину окна по обеим осям.
  it('should_put_the_only_child_in_the_middle_of_the_window', () => {
    const view = at(100, 100)
    const next = centerBranch(view, [box(300, 100)], VIEWPORT)

    expect(next.applyX(400)).toBe(VIEWPORT.width / 2)
    expect(next.applyY(150)).toBe(VIEWPORT.height / 2)
  })

  // Столбец детей: середина между верхом первого и низом последнего.
  it('should_center_the_whole_column_between_its_first_and_last_child', () => {
    const view = at(100, 400)
    const children = [box(300, 0), box(300, 200), box(300, 400)]
    const next = centerBranch(view, children, VIEWPORT)

    expect(next.applyY(250)).toBe(VIEWPORT.height / 2)
  })

  // Полотно едет и тогда, когда дети уже были на экране: человек раскрыл
  // ветку, чтобы смотреть на неё, а не искать её глазами.
  it('should_move_even_when_the_children_are_already_visible', () => {
    const view = at(100, 100)
    const next = centerBranch(view, [box(300, 100)], VIEWPORT)

    expect(next).not.toBe(view)
    expect(next.applyX(400)).toBe(VIEWPORT.width / 2)
  })

  // Столбец выше окна — всё равно серединой в середину: детей видно поровну
  // сверху и снизу.
  it('should_center_the_column_when_it_is_taller_than_the_window', () => {
    const view = at(100, 500)
    const children = [box(300, 0), box(300, 400), box(300, 800)]
    const next = centerBranch(view, children, VIEWPORT)

    expect(next.applyY(450)).toBe(VIEWPORT.height / 2)
  })

  // Середина окна отдана детям и на узком полотне: родитель уходит за левый
  // край, а не дети — за правый.
  it('should_center_the_children_even_if_the_parent_leaves_the_window', () => {
    const narrow = { width: 500, height: 600 }
    const view = at(100, 100)
    const next = centerBranch(view, [box(1200, 100)], narrow)

    expect(next.applyX(1300)).toBe(narrow.width / 2)
    expect(next.applyX(200)).toBeLessThan(0)
  })

  it('should_center_in_screen_pixels_at_any_scale', () => {
    const view = at(500, 100, 0.5)
    const next = centerBranch(view, [box(300, 100)], VIEWPORT)

    expect(next.k).toBe(0.5)
    expect(next.applyX(400)).toBe(VIEWPORT.width / 2)
    expect(next.applyY(150)).toBe(VIEWPORT.height / 2)
  })
})
