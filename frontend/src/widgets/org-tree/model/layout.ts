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
  /**
   * Коридор между рядом родителя и рядом детей: отрезок вниз от родителя,
   * перекладина и отрезки вниз к детям.
   *
   * В него входит подпись карточки ребёнка: она сидит на верхней кромке рамки
   * и выступает над ней на полстроки — 8 px (`ui/org-node-card.tsx`), а узел
   * меряется по рамке. Сорока хватает на выступ и на перекладину посередине с
   * воздухом над подписью.
   */
  level: 40,
  /** Просвет между братьями — между боковыми краями карточек. */
  sibling: 16,
  /** Просвет между соседями из разных веток — и между корнями. */
  group: 24,
  /** Радиус уголка, которым перекладина поворачивает к крайнему ребёнку. */
  elbow: 10,
  /** Просвет между карточками в столбике (подчинённые без своих подчинённых). */
  stack: 12,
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

/** Точка на полотне, в пикселях. */
export interface Point {
  x: number
  y: number
}

/**
 * Связь родителя с его рядом: от середины низа родителя к верху каждого
 * места в ряду. Место — карточка ребёнка или столбик целиком: к столбику идёт
 * одна линия, карточки внутри него не связываются (как на схемах в приказах).
 */
export interface TreeLink {
  from: Point
  to: readonly Point[]
}

export interface TreeLayout {
  boxes: ReadonlyMap<number, Box>
  links: readonly TreeLink[]
  /** Габариты всего дерева: от нуля до правого и нижнего края. */
  width: number
  height: number
  inset: Inset
}

/**
 * Узел раскладки: служебный корень над настоящими корнями, карточка или
 * столбик — несколько подчинённых без своих подчинённых, сложенных
 * вертикально в одно место ряда.
 */
type Item =
  | { kind: 'root' }
  | { kind: 'node'; id: number }
  | { kind: 'stack'; ids: readonly number[] }

export interface LayoutOptions {
  /**
   * Лист ли узел — нет ли у него подчинённых вовсе (не «свёрнут», а «нет»).
   * Задан — листья одного родителя складываются в столбик посередине его
   * ряда, а ветки встают в ряд по бокам; не задан — все дети в ряд.
   */
  isLeaf?: (id: number) => boolean
}

/**
 * Раскладка дерева сверху вниз: ряды по глубине — директор наверху, под ним
 * подчинённые, — и «аккуратное дерево» (Рейнгольд — Тилфорд) по горизонтали.
 *
 * Считает d3-hierarchy, а не вёрстка. Flex ставил родителя по центру ряда
 * *поддеревьев*: у одного ребёнка ветка на двадцать человек, у другого —
 * пустая, и родитель уезжал к первому. Аккуратное дерево ставит родителя ровно
 * посередине между карточками первого и последнего ребёнка — при трёх детях
 * над средним, — и при этом не даёт соседним веткам наезжать друг на друга.
 *
 * Ширина карточек может различаться (своя разметка узла), поэтому единица
 * ширины узла — пиксель, а расстояние между соседями считает `separation`:
 * полусуммы ширин плюс просвет. Так центры соседей расходятся ровно настолько,
 * чтобы между краями остался заданный зазор. Высоты разные (с метриками, без,
 * со скелетоном загрузки): ряд берёт высоту самой высокой карточки, и
 * карточки в нём выровнены по верху.
 *
 * Несколько корней держит служебный узел над ними: библиотека кладёт одно
 * дерево, а корней у оргструктуры может быть несколько.
 */
export function layoutTree(
  roots: readonly number[],
  /** Видимые дети узла — свёрнутая ветка в раскладке не участвует. */
  childrenOf: (id: number) => readonly number[],
  sizes: ReadonlyMap<number, Size>,
  options: LayoutOptions = {},
): TreeLayout {
  const sizeOf = (id: number): Size => {
    const size = sizes.get(id)
    if (size === undefined) {
      throw new Error(`Оргструктура: узел ${id} виден, но не измерен`)
    }
    return size
  }
  /** Столбик: ширина — самой широкой карточки, высота — сумма с просветами. */
  const stackSize = (ids: readonly number[]): Size => ({
    width: Math.max(...ids.map((id) => sizeOf(id).width)),
    height:
      ids.reduce((sum, id) => sum + sizeOf(id).height, 0) +
      SPACING.stack * (ids.length - 1),
  })
  const itemSize = (item: Item): Size =>
    item.kind === 'root'
      ? { width: 0, height: 0 }
      : item.kind === 'node'
        ? sizeOf(item.id)
        : stackSize(item.ids)

  const childrenItems = (item: Item): Item[] => {
    if (item.kind === 'stack') return []
    if (item.kind === 'root') {
      return roots.map((id) => ({ kind: 'node', id }) as const)
    }
    const kids = childrenOf(item.id)
    const isLeaf = options.isLeaf
    if (isLeaf === undefined) return kids.map((id) => ({ kind: 'node', id }) as const)
    const branches = kids.filter((id) => !isLeaf(id))
    const leaves = kids.filter((id) => isLeaf(id))
    const row: Item[] = branches.map((id) => ({ kind: 'node', id }) as const)
    if (leaves.length > 0) {
      // Столбик — посередине ряда: ветки расходятся от него в обе стороны,
      // как отделы директора между двумя замами на схеме.
      row.splice(Math.floor(row.length / 2), 0, { kind: 'stack', ids: leaves })
    }
    return row
  }

  const shape = hierarchy<Item>({ kind: 'root' }, childrenItems)
  const placed = tree<Item>()
    .nodeSize([1, 1])
    .separation((a, b) => {
      const siblings = a.parent === b.parent && a.parent?.data.kind !== 'root'
      return (
        (itemSize(a.data).width + itemSize(b.data).width) / 2 +
        (siblings ? SPACING.sibling : SPACING.group)
      )
    })(shape)

  // Высота ряда — по самому высокому месту в нём: ряды стоят ровно, и
  // перекладина к детям — на одной высоте для всех родителей ряда.
  const heights: number[] = []
  for (const node of placed.descendants()) {
    if (node.data.kind === 'root') continue
    const depth = node.depth - 1
    heights[depth] = Math.max(heights[depth] ?? 0, itemSize(node.data).height)
  }
  const rows: number[] = []
  let edge = 0
  for (const height of heights) {
    rows.push(edge)
    edge += height + SPACING.level
  }

  const boxes = new Map<number, Box>()
  /** Верх середины каждого места ряда — сюда приходит линия от родителя. */
  const slotTop = new Map<HierarchyNode<Item>, Point>()
  for (const node of placed.descendants()) {
    const item = node.data
    if (item.kind === 'root') continue
    const top = rows[node.depth - 1]
    // Библиотека кладёт корень в ноль, а ветки расходятся от него влево и
    // вправо; `x` у неё — ось братьев, то есть наша горизонталь.
    slotTop.set(node, { x: node.x, y: top })
    if (item.kind === 'node') {
      const size = sizeOf(item.id)
      boxes.set(item.id, { x: node.x - size.width / 2, y: top, ...size })
      continue
    }
    let y = top
    for (const id of item.ids) {
      const size = sizeOf(id)
      boxes.set(id, { x: node.x - size.width / 2, y, ...size })
      y += size.height + SPACING.stack
    }
  }

  let left = Infinity
  let right = -Infinity
  let bottom = 0
  for (const box of boxes.values()) {
    left = Math.min(left, box.x)
    right = Math.max(right, box.x + box.width)
    bottom = Math.max(bottom, box.y + box.height)
  }

  const links: TreeLink[] = []
  for (const node of placed.descendants()) {
    if (node.data.kind !== 'node' || !node.children?.length) continue
    const box = boxes.get(node.data.id)!
    links.push({
      from: { x: box.x + box.width / 2 - left, y: box.y + box.height },
      to: node.children.map((child) => {
        const point = slotTop.get(child)!
        return { x: point.x - left, y: point.y }
      }),
    })
  }

  if (boxes.size === 0) {
    return { boxes, links: [], width: 0, height: 0, inset: ZERO_INSET }
  }

  for (const box of boxes.values()) box.x -= left
  const width = right - left
  // На каждом краю крайних карточек может быть несколько (ряд корней,
  // одинаково широкие соседи); берётся самая большая половина — до середины
  // окна тогда доезжает середина каждой из них.
  const inset: Inset = { left: 0, top: 0, right: 0, bottom: 0 }
  for (const box of boxes.values()) {
    if (box.x === 0) inset.left = Math.max(inset.left, box.width / 2)
    if (box.x + box.width === width) {
      inset.right = Math.max(inset.right, box.width / 2)
    }
    if (box.y === 0) inset.top = Math.max(inset.top, box.height / 2)
    if (box.y + box.height === bottom) {
      inset.bottom = Math.max(inset.bottom, box.height / 2)
    }
  }
  return { boxes, links, width, height: bottom, inset }
}
