import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'
import { buildTree, defaultChildOrder, type TreeShape } from './build-tree'
import { DEFAULT_THRESHOLDS, statusOf, type OrgNodeStatus } from './status'
import type {
  InitialExpansion,
  OrgTreeMode,
  OrgBreadcrumbContext,
  OrgNodeAction,
  OrgNodeState,
  OrgTreeNode,
  OrgTreeProps,
  ResolvedAction,
} from './types'

const EMPTY_SET: ReadonlySet<number> = new Set()
const EMPTY_CHILDREN: readonly OrgTreeNode<never>[] = []

/** Множество с добавленным или убранным элементом — новое, не тронув прежнее. */
const withId = (
  source: ReadonlySet<number>,
  id: number,
  add: boolean,
): Set<number> => {
  const next = new Set(source)
  if (add) next.add(id)
  else next.delete(id)
  return next
}

/** Ключ запущенного обработчика: один и тот же пункт у разных узлов — разные. */
const runKey = (nodeId: number, actionId: string): string =>
  `${nodeId}:${actionId}`

function initialExpanded(
  shape: TreeShape<unknown>,
  initial: InitialExpansion,
): Set<number> {
  if (initial === 'none') return new Set()
  if (initial === 'all') return new Set(shape.byId.keys())
  if (initial === 'roots') return new Set(shape.roots)
  return new Set(initial)
}

export interface OrgTreeApi<T> {
  shape: TreeShape<T>
  mode: OrgTreeMode
  /** Корни того, что показывается сейчас: всё дерево или одно поддерево. */
  roots: readonly number[]
  /** Видимые узлы сверху вниз — по ним ходят стрелками. */
  visibleIds: readonly number[]
  /** Узел, на который смотрит Tab. Ровно один на всё дерево. */
  activeId: number | null
  setActiveId: (id: number) => void
  isExpanded: (id: number) => boolean
  toggle: (id: number) => void
  /**
   * Кого человек раскрыл или свернул последним — сам, кнопкой или клавишей.
   *
   * Ссылка, а не состояние: нужна не для перерисовки, а движению, чтобы
   * держать на месте экрана именно этот узел. Раскрытие «по умолчанию» и
   * подгрузка корней сюда не попадают — их никто не нажимал.
   */
  lastToggled: RefObject<number | null>
  retry: (id: number) => void
  isLoading: (id: number) => boolean
  hasLoadError: (id: number) => boolean
  focusSubtree: (id: number | null) => void
  childrenOf: (id: number) => readonly OrgTreeNode<T>[]
  statusOfNode: (node: OrgTreeNode<T>) => OrgNodeStatus
  resolveActions: (state: OrgNodeState<T>) => readonly ResolvedAction[]
  breadcrumb: OrgBreadcrumbContext<T> | null
}

/**
 * Вся логика дерева без единого элемента разметки.
 *
 * Разделение не ради моды на headless: у трёх страниц, ради которых дерево
 * писалось, разный вид карточки и разные действия, но одинаковые раскрытие,
 * обход с клавиатуры и правила статуса. Смешав их с разметкой, мы получили бы
 * три копии сложной части и один общий `<div>`.
 */
export function useOrgTree<T>(props: OrgTreeProps<T>): OrgTreeApi<T> {
  const {
    nodes,
    mode = 'readonly',
    expandedIds,
    onExpandedChange,
    defaultExpanded = 'roots',
    onLoadChildren,
    loadingIds,
    errorIds,
    thresholds = DEFAULT_THRESHOLDS,
    getStatus,
    focusId,
    onFocusChange,
    actions,
    sortChildren,
    labelOf,
  } = props

  const comparator = useMemo(
    () => sortChildren ?? defaultChildOrder<T>(labelOf),
    [sortChildren, labelOf],
  )

  // Дерево пересобирается только когда изменился сам список узлов. Раскрытие
  // ветки список не трогает — значит и перестройки не вызывает.
  const shape = useMemo(
    () => buildTree(nodes, comparator),
    [nodes, comparator],
  )

  // --- раскрытие: управляемое снаружи или своё ---------------------------

  const [ownExpanded, setOwnExpanded] = useState<Set<number>>(() =>
    initialExpanded(shape, defaultExpanded),
  )
  const expanded = expandedIds ?? ownExpanded

  const setExpanded = useCallback(
    (next: Set<number>) => {
      if (expandedIds === undefined) setOwnExpanded(next)
      onExpandedChange?.(next)
    },
    [expandedIds, onExpandedChange],
  )

  // --- ленивая подгрузка --------------------------------------------------

  // Собственные состояния загрузки: обещание держит само дерево, значит и знать
  // о нём должно оно. Одноимённые свойства не заменяют их, а дополняют — на
  // случай, когда контейнер начал загрузку сам, раньше первого раскрытия.
  const [loading, setLoading] = useState<ReadonlySet<number>>(EMPTY_SET)
  const [failed, setFailed] = useState<ReadonlySet<number>>(EMPTY_SET)
  const requested = useRef(new Set<number>())

  const load = useCallback(
    (id: number) => {
      if (onLoadChildren === undefined) return
      requested.current.add(id)
      setFailed((current) => withId(current, id, false))
      setLoading((current) => withId(current, id, true))
      void onLoadChildren(id).then(
        () => setLoading((current) => withId(current, id, false)),
        () => {
          setLoading((current) => withId(current, id, false))
          setFailed((current) => withId(current, id, true))
          // Загрузка, провалившаяся молча, выглядит как узел без подчинённых.
          // Разрешаем повтор, иначе «Повторить» ничего бы не делала.
          requested.current.delete(id)
        },
      )
    },
    [onLoadChildren],
  )

  const lastToggled = useRef<number | null>(null)

  const toggle = useCallback(
    (id: number) => {
      lastToggled.current = id
      const willOpen = !expanded.has(id)
      const next = new Set(expanded)
      if (willOpen) next.add(id)
      else next.delete(id)
      setExpanded(next)
      // Только при ПЕРВОМ раскрытии: свернуть и развернуть обратно — это не
      // повод спрашивать сервер заново.
      if (willOpen && !requested.current.has(id)) load(id)
    },
    [expanded, setExpanded, load],
  )

  const isLoading = useCallback(
    (id: number) => loading.has(id) || (loadingIds?.has(id) ?? false),
    [loading, loadingIds],
  )
  const hasLoadError = useCallback(
    (id: number) => failed.has(id) || (errorIds?.has(id) ?? false),
    [failed, errorIds],
  )

  // --- показ поддерева ----------------------------------------------------

  const [ownFocus, setOwnFocus] = useState<number | null>(null)
  const requestedFocus = focusId !== undefined ? focusId : ownFocus

  /**
   * Узел, на котором стоит показ, — но только если он действительно загружен.
   *
   * Проверка на месте, а не эффектом, сбрасывающим состояние: узел мог уехать
   * из списка (человека перевесили к другому руководителю и список
   * перезапросили), и показывать вместо поддерева пустой экран нельзя. Сброс
   * именно вычислением, а не записью, — узел вернётся, и с ним вернётся показ.
   */
  const focused =
    requestedFocus !== null && shape.byId.has(requestedFocus)
      ? requestedFocus
      : null

  const focusSubtree = useCallback(
    (id: number | null) => {
      if (focusId === undefined) setOwnFocus(id)
      onFocusChange?.(id)
    },
    [focusId, onFocusChange],
  )

  const roots = useMemo(
    () => (focused !== null ? [focused] : shape.roots),
    [focused, shape],
  )

  const breadcrumb = useMemo<OrgBreadcrumbContext<T> | null>(() => {
    if (focused === null) return null
    const trail: number[] = []
    let cursor: number | null = focused
    const seen = new Set<number>()
    while (cursor !== null && !seen.has(cursor)) {
      seen.add(cursor)
      trail.unshift(cursor)
      cursor = shape.parentOf.get(cursor) ?? null
    }
    return {
      trail: trail.map((id) => {
        const node = shape.byId.get(id)!
        return { node, data: node.data, focus: () => focusSubtree(id) }
      }),
      reset: () => focusSubtree(null),
    }
  }, [focused, shape, focusSubtree])

  // --- видимые узлы: по ним ходят стрелками -------------------------------

  const visibleIds = useMemo(() => {
    const flat: number[] = []
    const walk = (id: number): void => {
      flat.push(id)
      if (!expanded.has(id)) return
      for (const child of shape.childrenOf.get(id) ?? []) walk(child)
    }
    for (const root of roots) walk(root)
    return flat
  }, [roots, expanded, shape])

  const [activeId, setActiveId] = useState<number | null>(null)
  // Ровно один узел в обходе Tab. Если тот, что был, скрылся — свернули ветку
  // или перешли в поддерево, — переносим отметку на первый видимый, иначе
  // клавиатура теряет точку входа в дерево.
  const active =
    activeId !== null && visibleIds.includes(activeId)
      ? activeId
      : (visibleIds[0] ?? null)

  // --- статусы и действия --------------------------------------------------

  const statusOfNode = useCallback(
    (node: OrgTreeNode<T>): OrgNodeStatus =>
      getStatus ? getStatus(node) : statusOf(node.metrics, thresholds),
    [getStatus, thresholds],
  )

  const [running, setRunning] = useState<ReadonlySet<string>>(new Set<string>())

  const runAction = useCallback(
    (state: OrgNodeState<T>, action: OrgNodeAction<T>) => {
      const key = runKey(state.node.id, action.id)
      setRunning((current) => new Set(current).add(key))
      // Через `Promise.resolve`, чтобы синхронный бросок из `run` тоже стал
      // отказом: иначе `finally` не дошёл бы и пункт навсегда остался бы с
      // крутилкой. Свои ошибки действие показывает само, сюда попадает лишь
      // то, что оно упустило, — и молчать об этом нельзя.
      void Promise.resolve()
        .then(() => action.run(state))
        .catch((error: unknown) => {
          console.error(
            `[OrgTree] Действие «${action.id}» на узле ${state.node.id} завершилось ошибкой`,
            error,
          )
        })
        .finally(() => {
          setRunning((current) => {
            const next = new Set(current)
            next.delete(key)
            return next
          })
        })
    },
    [],
  )

  const resolveActions = useCallback(
    (state: OrgNodeState<T>): readonly ResolvedAction[] => {
      if (actions === undefined) return []
      const list = typeof actions === 'function' ? actions(state) : actions
      return list
        .filter((action) => action.isVisible?.(state) ?? true)
        .map((action) => {
          const verdict = action.isDisabled?.(state) ?? false
          const disabled = verdict !== false
          return {
            id: action.id,
            label: action.label(state),
            icon: action.icon,
            disabled,
            disabledReason:
              typeof verdict === 'object' ? verdict.reason : null,
            running: running.has(runKey(state.node.id, action.id)),
            confirm: action.confirm?.(state) ?? null,
            run: () => runAction(state, action),
          }
        })
    },
    [actions, running, runAction],
  )

  /**
   * Дети каждого узла — готовыми массивами, посчитанными один раз на дерево.
   *
   * Не функция, собирающая массив на каждый вызов: такой массив был бы новым
   * объектом при каждом рендере, и `useMemo` внутри узла, и `memo` на самом
   * узле сравнивали бы его по ссылке и каждый раз решали, что он изменился.
   */
  const childNodes = useMemo(() => {
    const map = new Map<number, readonly OrgTreeNode<T>[]>()
    for (const [parent, ids] of shape.childrenOf) {
      map.set(
        parent,
        ids.map((child) => shape.byId.get(child)!),
      )
    }
    return map
  }, [shape])

  const childrenOf = useCallback(
    (id: number): readonly OrgTreeNode<T>[] =>
      childNodes.get(id) ?? (EMPTY_CHILDREN as readonly OrgTreeNode<T>[]),
    [childNodes],
  )

  const isExpanded = useCallback((id: number) => expanded.has(id), [expanded])

  return {
    shape,
    mode,
    roots,
    visibleIds,
    activeId: active,
    setActiveId,
    isExpanded,
    toggle,
    lastToggled,
    retry: load,
    isLoading,
    hasLoadError,
    focusSubtree,
    childrenOf,
    statusOfNode,
    resolveActions,
    breadcrumb,
  }
}
