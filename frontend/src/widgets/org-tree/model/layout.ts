import { hierarchy, tree, type HierarchyNode } from 'd3-hierarchy'

export interface Size {
  width: number
  height: number
}

/** Место узла на полотне: левый верхний угол и размер, в пикселях. */
export interface Box extends Size {
  x: number
  y: number
}

/**
 * Расстояния раскладки, в пикселях.
 *
 * Единственный источник и для расчёта, и для линий связей: CSS получает их
 * переменными от `use-tree-layout.ts`. Записать те же числа в `org-tree.css`
 * значило бы держать два экземпляра одной константы и однажды поправить один.
 */
export const SPACING = {
  /** Коридор между колонкой родителя и колонкой детей: вертикаль и два отрезка к ней. */
  column: 36,
  /**
   * Просвет между братьями.
   *
   * В него входит подпись карточки: она сидит на верхней кромке рамки и
   * выступает над ней на полстроки — 8 px (`ui/org-node-card.tsx`), а узел
   * меряется по рамке. Шестнадцати хватает на выступ и на столько же воздуха
   * над ним.
   */
  sibling: 16,
  /** Просвет между соседями из разных веток — и между корнями. */
  group: 24,
  /** Радиус уголка, которым вертикаль поворачивает к крайнему ребёнку. */
  elbow: 10,
} as const

/**
 * Половины крайних карточек — на сколько середина крайней карточки отстоит от
 * края дерева с каждой стороны. Нужны границам панорамы: до середины окна
 * должна доезжать середина крайней карточки, а не её край.
 */
export interface Inset {
  left: number
  top: number
  right: number
  bottom: number
}

export const ZERO_INSET: Inset = { left: 0, top: 0, right: 0, bottom: 0 }

export interface TreeLayout {
  boxes: ReadonlyMap<number, Box>
  /** Габариты всего дерева: от нуля до правого и нижнего края. */
  width: number
  height: number
  inset: Inset
}

/** Узел раскладки; `null` — служебный корень, за которым стоят настоящие. */
interface Item {
  id: number | null
}

/**
 * Раскладка дерева слева направо: столбцы по глубине, «аккуратное дерево»
 * (Рейнгольд — Тилфорд) по вертикали.
 *
 * Считает d3-hierarchy, а не вёрстка. Flex ставил родителя по центру столбца
 * *поддеревьев*: у одного ребёнка ветка на двадцать человек, у другого —
 * пустая, и родитель уезжал к первому. Аккуратное дерево ставит родителя ровно
 * посередине между карточками первого и последнего ребёнка — при трёх детях
 * вровень со средним, — и при этом не даёт соседним веткам наезжать друг на
 * друга.
 *
 * Высота карточек разная (с метриками, без, со скелетоном загрузки), поэтому
 * единица ширины узла — пиксель, а расстояние между соседями считает
 * `separation`: полусуммы высот плюс просвет. Так центры соседей расходятся
 * ровно настолько, чтобы между краями остался заданный зазор.
 *
 * Несколько корней держит служебный узел над ними: библиотека кладёт одно
 * дерево, а корней у оргструктуры может быть несколько.
 */
export function layoutTree(
  roots: readonly number[],
  /** Видимые дети узла — свёрнутая ветка в раскладке не участвует. */
  childrenOf: (id: number) => readonly number[],
  sizes: ReadonlyMap<number, Size>,
): TreeLayout {
  const sizeOf = (id: number): Size => {
    const size = sizes.get(id)
    if (size === undefined) {
      throw new Error(`Оргструктура: узел ${id} виден, но не измерен`)
    }
    return size
  }
  const heightOf = (node: HierarchyNode<Item>): number =>
    node.data.id === null ? 0 : sizeOf(node.data.id).height

  const shape = hierarchy<Item>({ id: null }, (item) =>
    (item.id === null ? roots : childrenOf(item.id)).map((id) => ({ id })),
  )
  const placed = tree<Item>()
    .nodeSize([1, 1])
    .separation((a, b) => {
      const siblings = a.parent === b.parent && a.parent?.data.id !== null
      return (
        (heightOf(a) + heightOf(b)) / 2 +
        (siblings ? SPACING.sibling : SPACING.group)
      )
    })(shape)

  // Ширина столбца — по самой широкой карточке в нём: колонки должны стоять
  // ровно, даже если чья-то разметка узла шире остальных.
  const widths: number[] = []
  for (const node of placed.descendants()) {
    if (node.data.id === null) continue
    const depth = node.depth - 1
    widths[depth] = Math.max(widths[depth] ?? 0, sizeOf(node.data.id).width)
  }
  const columns: number[] = []
  let edge = 0
  for (const width of widths) {
    columns.push(edge)
    edge += width + SPACING.column
  }

  const boxes = new Map<number, Box>()
  let top = Infinity
  let bottom = -Infinity
  let right = 0
  for (const node of placed.descendants()) {
    if (node.data.id === null) continue
    const size = sizeOf(node.data.id)
    // Библиотека кладёт корень в ноль, а ветки расходятся от него вверх и
    // вниз; `x` у неё — ось братьев, то есть наша вертикаль.
    const box: Box = {
      x: columns[node.depth - 1],
      y: node.x - size.height / 2,
      ...size,
    }
    boxes.set(node.data.id, box)
    top = Math.min(top, box.y)
    bottom = Math.max(bottom, box.y + box.height)
    right = Math.max(right, box.x + box.width)
  }
  if (boxes.size === 0) {
    return { boxes, width: 0, height: 0, inset: ZERO_INSET }
  }

  for (const box of boxes.values()) box.y -= top
  const height = bottom - top
  // На каждом краю крайних карточек может быть несколько (столбец корней,
  // одинаково высокие соседи); берётся самая большая половина — до середины
  // окна тогда доезжает середина каждой из них.
  const inset: Inset = { left: 0, top: 0, right: 0, bottom: 0 }
  for (const box of boxes.values()) {
    if (box.x === 0) inset.left = Math.max(inset.left, box.width / 2)
    if (box.x + box.width === right) {
      inset.right = Math.max(inset.right, box.width / 2)
    }
    if (box.y === 0) inset.top = Math.max(inset.top, box.height / 2)
    if (box.y + box.height === height) {
      inset.bottom = Math.max(inset.bottom, box.height / 2)
    }
  }
  return { boxes, width: right, height, inset }
}
