import type { OrgTreeNode } from './types'

/**
 * Дерево, собранное из плоского списка.
 *
 * Наружу отдаётся не вложенная структура, а три карты. Причина в том, как
 * деревом пользуются: раскрытие ветки, хлебные крошки и обход с клавиатуры —
 * это вопросы «кто дети такого-то» и «кто родитель такого-то», а по вложенному
 * объекту на них отвечают поиском по всей структуре.
 */
export interface TreeShape<T> {
  /** Узлы без родителя — в том порядке, в каком их показывать. */
  roots: readonly number[]
  childrenOf: ReadonlyMap<number, readonly number[]>
  parentOf: ReadonlyMap<number, number | null>
  byId: ReadonlyMap<number, OrgTreeNode<T>>
  /**
   * Узлы, у которых пришлось оборвать связь с руководителем, потому что она
   * замыкала круг. Каждый такой узел показан корнем.
   */
  brokenCycles: readonly number[]
}

export type ChildComparator<T> = (
  a: OrgTreeNode<T>,
  b: OrgTreeNode<T>,
) => number

/**
 * Порядок по умолчанию: сначала ветки, потом одиночные узлы; внутри — по
 * имени, при равенстве по идентификатору.
 *
 * Ветки впереди — ради вершины. Дерево растёт сверху вниз, корни стоят одним
 * рядом, и пока иерархия заполнена не вся, рядом с директором стоят сотни
 * никому не подчинённых должностей. По алфавиту директор уезжал за десяток
 * экранов вправо; ветка (узел с подчинёнными, `childCount`) открывается
 * первой. Так же и ниже: начальники отделов — впереди специалистов.
 *
 * Вторая ступень обязательна: сортировка без неё не стабильна, и два
 * однофамильца менялись бы местами между перерисовками. Безымянные уходят в
 * конец — это заготовки карточек, а не люди, которых ищут глазами.
 */
export function defaultChildOrder<T>(
  labelOf: (node: OrgTreeNode<T>) => string | null,
): ChildComparator<T> {
  const isBranch = (node: OrgTreeNode<T>): number => ((node.childCount ?? 0) > 0 ? 1 : 0)
  return (a, b) => {
    const byBranch = isBranch(b) - isBranch(a)
    if (byBranch !== 0) return byBranch
    const left = labelOf(a)
    const right = labelOf(b)
    if (left === null || left === '') return right === null || right === '' ? a.id - b.id : 1
    if (right === null || right === '') return -1
    const byName = left.localeCompare(right, 'ru')
    return byName !== 0 ? byName : a.id - b.id
  }
}

const UNVISITED = 0
const VISITING = 1
const SAFE = 2

/**
 * Собирает дерево из плоского списка узлов.
 *
 * Три правила, ради которых это отдельная функция с тестами:
 *
 * 1. **Корней может быть несколько.** Пока иерархия не заполнена целиком,
 *    справочник и есть россыпь корней — это нормальное состояние, а не ошибка.
 * 2. **Узел с незагруженным родителем становится корнем.** При ленивой
 *    подгрузке в списке лежит кусок дерева, и требовать, чтобы родитель уже
 *    приехал, значило бы прятать половину загруженного.
 * 3. **Круг не вешает компонент.** Сервер круг не создаст — его ловит проверка
 *    при смене руководителя, — но данные могли быть испорчены мимо приложения,
 *    и обход «вверх, пока есть родитель» по такому кольцу не закончился бы
 *    никогда. Связь, замкнувшая кольцо, рвётся, узел становится корнем, и в
 *    разработке об этом пишется предупреждение: молча починенные данные хуже
 *    сломанных, их никто не пойдёт чинить по-настоящему.
 */
export function buildTree<T>(
  nodes: readonly OrgTreeNode<T>[],
  sortChildren: ChildComparator<T>,
): TreeShape<T> {
  const byId = new Map<number, OrgTreeNode<T>>()
  for (const node of nodes) byId.set(node.id, node)

  // Родитель «по факту»: ссылка наружу загруженного куска — это корень.
  const parentOf = new Map<number, number | null>()
  for (const node of nodes) {
    const parent = node.parentId
    parentOf.set(node.id, parent !== null && byId.has(parent) ? parent : null)
  }

  const brokenCycles = breakCycles(nodes, parentOf)

  const roots: number[] = []
  const childrenOf = new Map<number, number[]>()
  for (const node of nodes) {
    const parent = parentOf.get(node.id) ?? null
    if (parent === null) {
      roots.push(node.id)
      continue
    }
    const siblings = childrenOf.get(parent)
    if (siblings === undefined) childrenOf.set(parent, [node.id])
    else siblings.push(node.id)
  }

  const order = (ids: number[]): number[] =>
    ids.sort((a, b) => sortChildren(byId.get(a)!, byId.get(b)!))

  order(roots)
  for (const siblings of childrenOf.values()) order(siblings)

  return { roots, childrenOf, parentOf, byId, brokenCycles }
}

/**
 * Обход вверх от каждого узла с пометками «иду» и «проверен».
 *
 * Пометка «проверен» и делает обход линейным: длинная ветка разбирается один
 * раз, а не заново для каждого своего листа.
 */
function breakCycles<T>(
  nodes: readonly OrgTreeNode<T>[],
  parentOf: Map<number, number | null>,
): number[] {
  const state = new Map<number, number>()
  const broken: number[] = []

  for (const node of nodes) {
    if ((state.get(node.id) ?? UNVISITED) !== UNVISITED) continue

    const path: number[] = []
    let cursor: number | null = node.id
    while (cursor !== null && (state.get(cursor) ?? UNVISITED) === UNVISITED) {
      state.set(cursor, VISITING)
      path.push(cursor)
      cursor = parentOf.get(cursor) ?? null
    }

    if (cursor !== null && state.get(cursor) === VISITING) {
      parentOf.set(cursor, null)
      broken.push(cursor)
      if (import.meta.env.DEV) {
        console.warn(
          `[OrgTree] Круг в иерархии: ${path.join(' → ')} → ${cursor}. ` +
            `Связь узла ${cursor} с руководителем оборвана, он показан корнем.`,
        )
      }
    }

    for (const id of path) state.set(id, SAFE)
  }

  return broken
}
