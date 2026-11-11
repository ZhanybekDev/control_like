import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildTree, defaultChildOrder } from './build-tree'
import type { OrgTreeNode } from './types'

interface Person {
  name: string
}

const node = (
  id: number,
  parentId: number | null,
  name = `Имя ${id}`,
): OrgTreeNode<Person> => ({ id, parentId, data: { name } })

const order = defaultChildOrder<Person>((item) => item.data.name)

const shapeOf = (nodes: OrgTreeNode<Person>[]) => buildTree(nodes, order)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('buildTree', () => {
  it('should_nest_children_under_their_parent', () => {
    const tree = shapeOf([node(1, null), node(2, 1), node(3, 2)])

    expect(tree.roots).toEqual([1])
    expect(tree.childrenOf.get(1)).toEqual([2])
    expect(tree.childrenOf.get(2)).toEqual([3])
    expect(tree.childrenOf.get(3)).toBeUndefined()
  })

  // Пока иерархия не заполнена целиком, справочник и есть россыпь корней —
  // это нормальное состояние, а не ошибка загрузки.
  it('should_keep_every_root_when_there_is_more_than_one', () => {
    const tree = shapeOf([
      node(1, null, 'Борис'),
      node(2, null, 'Анна'),
      node(3, 1, 'Вера'),
    ])

    expect(tree.roots).toEqual([2, 1])
    expect(tree.brokenCycles).toEqual([])
  })

  // При ленивой подгрузке в списке лежит кусок дерева: требовать, чтобы
  // родитель уже приехал, значило бы спрятать половину загруженного.
  it('should_treat_a_node_whose_parent_is_not_loaded_as_a_root', () => {
    const tree = shapeOf([node(5, 99), node(6, 5)])

    expect(tree.roots).toEqual([5])
    expect(tree.parentOf.get(5)).toBeNull()
    expect(tree.childrenOf.get(5)).toEqual([6])
  })

  it('should_place_a_node_pointing_at_itself_at_the_root', () => {
    const tree = shapeOf([node(1, 1)])

    expect(tree.roots).toEqual([1])
    expect(tree.brokenCycles).toEqual([1])
  })

  // Сервер круг не создаст, но данные могли быть испорчены мимо приложения,
  // и обход «вверх, пока есть родитель» по кольцу не кончился бы никогда.
  it('should_break_a_loop_instead_of_hanging', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const tree = shapeOf([node(1, 3), node(2, 1), node(3, 2)])

    expect(tree.brokenCycles).toHaveLength(1)
    expect(tree.roots).toHaveLength(1)
    // Все три узла остались в дереве: круг разорван, а не выброшен.
    const reachable = new Set<number>()
    const walk = (id: number): void => {
      reachable.add(id)
      for (const child of tree.childrenOf.get(id) ?? []) walk(child)
    }
    for (const root of tree.roots) walk(root)
    expect([...reachable].sort()).toEqual([1, 2, 3])
  })

  // Молча починенные данные хуже сломанных: их никто не пойдёт чинить.
  it('should_warn_in_development_when_it_breaks_a_loop', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    shapeOf([node(1, 2), node(2, 1)])

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('Круг в иерархии')
  })

  it('should_survive_two_separate_loops', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const tree = shapeOf([
      node(1, 2),
      node(2, 1),
      node(3, 4),
      node(4, 3),
      node(5, null),
    ])

    expect(tree.brokenCycles).toHaveLength(2)
    expect(tree.byId.size).toBe(5)
  })

  it('should_order_children_by_name_and_break_ties_by_id', () => {
    const tree = shapeOf([
      node(1, null, 'Корень'),
      node(4, 1, 'Пётр'),
      node(2, 1, 'Анна'),
      node(3, 1, 'Анна'),
    ])

    expect(tree.childrenOf.get(1)).toEqual([2, 3, 4])
  })

  // Корни стоят одним рядом: директор с подчинёнными — первым, а не по
  // алфавиту среди сотен никому не подчинённых должностей.
  it('should_put_branches_before_single_nodes', () => {
    const tree = shapeOf([
      { ...node(1, null, 'Директор'), childCount: 2 },
      node(2, null, 'Архивариус'),
      node(3, null, 'Бухгалтер'),
      { ...node(4, null, 'Юрист'), childCount: 1 },
    ])

    expect(tree.roots).toEqual([1, 4, 2, 3])
  })

  // Заготовка карточки без имени — не человек, которого ищут глазами.
  it('should_push_nameless_nodes_to_the_end', () => {
    const tree = shapeOf([
      node(1, null, 'Корень'),
      node(2, 1, ''),
      node(3, 1, 'Анна'),
    ])

    expect(tree.childrenOf.get(1)).toEqual([3, 2])
  })

  it('should_return_an_empty_shape_for_an_empty_list', () => {
    const tree = shapeOf([])

    expect(tree.roots).toEqual([])
    expect(tree.byId.size).toBe(0)
    expect(tree.brokenCycles).toEqual([])
  })

  // Глубокая ветка разбирается один раз, а не заново для каждого листа —
  // иначе обход был бы квадратичным, а на длинной цепочке ещё и медленным.
  it('should_stay_linear_on_a_long_chain', () => {
    const chain = Array.from({ length: 5000 }, (_, index) =>
      node(index + 1, index === 0 ? null : index),
    )

    const started = performance.now()
    const tree = buildTree(chain, order)

    expect(tree.roots).toEqual([1])
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
