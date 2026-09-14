import { memo, useCallback, useMemo, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/shared/ui'
import type { OrgTreeApi } from '../model/use-org-tree'
import type {
  OrgNodeContext,
  OrgNodeState,
  OrgTreeNode as TreeNode,
} from '../model/types'
import { OrgNodeActions } from './org-node-actions'
import { OrgNodeCard, OrgNodeDetails, type OrgCardData } from './org-node-card'

export interface OrgTreeNodeViewProps<T> {
  id: number
  depth: number
  /** Какой по счёту среди братьев и сколько их всего — для `aria-posinset`. */
  position: number
  setSize: number
  api: OrgTreeApi<T>
  labelOf: (node: TreeNode<T>) => string | null
  cardOf?: (node: TreeNode<T>) => OrgCardData
  renderNode?: (context: OrgNodeContext<T>) => ReactNode
  renderActions?: (context: OrgNodeContext<T>) => ReactNode
  renderExtraDetails?: (context: OrgNodeContext<T>) => ReactNode
  onActivate?: (context: OrgNodeContext<T>) => void
  register: (id: number, element: HTMLElement | null) => void
}

function OrgTreeNodeViewInner<T>({
  id,
  depth,
  position,
  setSize,
  api,
  labelOf,
  cardOf,
  renderNode,
  renderActions,
  renderExtraDetails,
  onActivate,
  register,
}: OrgTreeNodeViewProps<T>) {
  const { t } = useTranslation()
  const node = api.shape.byId.get(id)
  const expanded = api.isExpanded(id)
  const loading = api.isLoading(id)
  const loadError = api.hasLoadError(id)
  const children = api.childrenOf(id)
  const active = api.activeId === id

  const bindRef = useCallback(
    (element: HTMLElement | null) => register(id, element),
    [register, id],
  )
  const toggle = useCallback(() => api.toggle(id), [api, id])
  const retry = useCallback(() => api.retry(id), [api, id])
  const focusSubtree = useCallback(() => api.focusSubtree(id), [api, id])

  const state = useMemo<OrgNodeState<T> | null>(() => {
    if (node === undefined) return null
    const known = node.childCount
    return {
      node,
      data: node.data,
      depth,
      status: api.statusOfNode(node),
      mode: api.mode,
      expanded,
      loading,
      loadError,
      // Кнопка раскрытия нужна и до первой загрузки: сервер сообщает число
      // подчинённых заранее, иначе узел с детьми выглядел бы листом.
      hasChildren: (known ?? 0) > 0 || children.length > 0,
      childCount: known ?? (children.length > 0 ? children.length : null),
      children,
      toggle,
      retry,
      focusSubtree,
    }
  }, [
    node,
    depth,
    api,
    expanded,
    loading,
    loadError,
    children,
    toggle,
    retry,
    focusSubtree,
  ])

  const context = useMemo<OrgNodeContext<T> | null>(
    () => (state === null ? null : { ...state, actions: api.resolveActions(state) }),
    [state, api],
  )

  if (node === undefined || state === null || context === null) return null

  const name = labelOf(node) ?? t('org.noName')
  const person = cardOf?.(node)

  /**
   * Нажатие по карточке целиком — то же, что Enter на ней: действие страницы,
   * а без него раскрытие. В стрелку размером с ноготь целиться незачем, когда
   * рядом лежит карточка в четверть тысячи пикселей шириной.
   *
   * Кнопки и ссылки внутри карточки делают своё дело сами — стрелка раскрытия,
   * меню действий, «Повторить», ссылки в справке, — поэтому их нажатия сюда не
   * доходят: иначе стрелка раскрывала бы ветку дважды и тем закрывала обратно.
   */
  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (
      event.target instanceof Element &&
      event.target.closest('button, a, input, select, textarea') !== null
    ) {
      return
    }
    if (onActivate !== undefined) {
      onActivate(context)
      return
    }
    if (state.hasChildren) toggle()
  }

  const body = (
    <div
      ref={bindRef}
      // Блуждающий tabindex: в обходе Tab ровно один узел на всё дерево,
      // остальные достаются стрелками. Иначе, чтобы выйти из дерева, пришлось
      // бы нажать Tab столько раз, сколько в нём людей.
      tabIndex={active ? 0 : -1}
      onFocus={() => api.setActiveId(id)}
      onClick={handleClick}
      // Курсор берёт на себя CSS: на полотне у окна своя «рука», и класс
      // Tailwind ей проигрывает по весу селектора (`ui/org-tree.css`).
      data-clickable={onActivate !== undefined || state.hasChildren ? '' : undefined}
      className="org-tree-node rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {renderNode ? (
        renderNode(context)
      ) : person ? (
        <OrgNodeCard
          context={context}
          person={person}
          actionsSlot={
            renderActions ? (
              renderActions(context)
            ) : (
              <OrgNodeActions actions={context.actions} label={name} />
            )
          }
        />
      ) : (
        // Ни своей разметки, ни адаптера карточки — показываем то немногое,
        // что ядро знает наверняка. Пустой узел был бы хуже: дерево
        // выглядело бы загруженным и при этом пустым.
        <div className="w-48 rounded-xl bg-card p-3 text-sm ring-1 ring-border">
          {name}
        </div>
      )}
    </div>
  )

  return (
    <li
      className="org-tree-branch"
      role="treeitem"
      aria-expanded={state.hasChildren ? expanded : undefined}
      aria-level={depth + 1}
      aria-posinset={position}
      aria-setsize={setSize}
      aria-busy={loading || undefined}
      aria-label={name}
    >
      {/* Справка всплывает по наведению на весь узел — и по фокусу, потому что
          подцеплена к тому же элементу, что держит блуждающий tabindex.
          Клавиатура получает её теми же стрелками, что ведут по дереву, без
          отдельного «нажмите, чтобы посмотреть». Своя разметка узла справки не
          получает: что показывать, знает тогда только страница. */}
      {person !== undefined && renderNode === undefined ? (
        <HoverCard>
          <HoverCardTrigger asChild>{body}</HoverCardTrigger>
          <HoverCardContent align="start" side="top" className="space-y-1.5">
            <OrgNodeDetails person={person} metrics={node.metrics}>
              {renderExtraDetails?.(context)}
            </OrgNodeDetails>
          </HoverCardContent>
        </HoverCard>
      ) : (
        body
      )}

      {expanded && children.length > 0 ? (
        <ul className="org-tree-level" role="group">
          {children.map((child, index) => (
            <OrgTreeNodeView
              key={child.id}
              id={child.id}
              depth={depth + 1}
              position={index + 1}
              setSize={children.length}
              api={api}
              labelOf={labelOf}
              cardOf={cardOf}
              renderNode={renderNode}
              renderActions={renderActions}
              renderExtraDetails={renderExtraDetails}
              onActivate={onActivate}
              register={register}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/**
 * Узел под `memo`, а его тяжёлые части — под `useMemo`.
 *
 * Честно про границы: раскрытие ветки меняет состояние дерева, а вместе с ним и
 * `api`, поэтому сравнение пропсов перерисовку узлов не остановит. Что `memo` и
 * мемоизация действительно дают — так это дешёвые перерисовки, не
 * зависящие от дерева (смена языка, ресайз родителя), и неизменные ссылки на
 * список детей: без них `AccountAvatar` внутри карточки перезапрашивал бы фото
 * на каждое нажатие, потому что его эффект смотрит на identity зависимостей.
 */
export const OrgTreeNodeView = memo(OrgTreeNodeViewInner) as typeof OrgTreeNodeViewInner
