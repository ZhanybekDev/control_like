import { useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNodeRegistry } from '../model/use-node-registry'
import { useOrgTree } from '../model/use-org-tree'
import { usePanelHeight } from '../model/use-panel-height'
import { useTreeKeyboard } from '../model/use-tree-keyboard'
import { useTreeMotion } from '../model/use-tree-motion'
import type { OrgNodeContext, OrgTreeNode, OrgTreeProps } from '../model/types'
import { OrgBreadcrumbs } from './org-breadcrumbs'
import { OrgTreeNodeView } from './org-tree-node'
import type { OrgCardData } from './org-node-card'
import './org-tree.css'

export interface OrgTreeViewProps<T> extends OrgTreeProps<T> {
  /**
   * Как достать из данных то, что показывает карточка по умолчанию.
   *
   * Без него и без `renderNode` узел покажет одну подпись: ядро дерева не
   * знает, что лежит в `data`, и догадываться о полях по именам значило бы
   * ломаться молча при первом же переименовании.
   */
  cardOf?: (node: OrgTreeNode<T>) => OrgCardData
}

/**
 * Дерево оргструктуры: растёт слева направо.
 *
 * Раскладка — обычный DOM: уровень это flex-столбец справа от карточки, связи —
 * рамки на псевдоэлементах (см. `org-tree.css`). Ни canvas, ни SVG, ни расчёта
 * координат: узлы не перетаскиваются, а значит вся работа, ради которой берут
 * графовые библиотеки, здесь не нужна. Единственное, что меряется, — переезд
 * карточек при раскрытии, и только чтобы его сгладить (`use-tree-motion`).
 *
 * Доступность — шаблон `tree` из WAI-ARIA: роли `tree` / `treeitem` / `group`,
 * `aria-expanded`, `aria-level`, `aria-posinset`, `aria-setsize` и блуждающий
 * tabindex. Стрелки, Home, End и Enter — в `useTreeKeyboard`.
 */
export function OrgTree<T>(props: OrgTreeViewProps<T>) {
  const { t } = useTranslation()
  const {
    labelOf,
    cardOf,
    renderNode,
    renderActions,
    renderExtraDetails,
    renderBreadcrumb,
    onActivate,
    emptyState,
    ariaLabel,
    className,
  } = props

  const api = useOrgTree(props)
  const root = useRef<HTMLUListElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const { register, elements } = useNodeRegistry()
  const parentOf = useCallback(
    (id: number) => api.shape.parentOf.get(id) ?? null,
    [api.shape],
  )
  const bindViewport = usePanelHeight(viewport)
  useTreeMotion(
    root,
    viewport,
    elements,
    api.visibleIds,
    parentOf,
    api.lastToggled,
  )

  const activate = useCallback(
    (context: OrgNodeContext<T>) => onActivate?.(context),
    [onActivate],
  )

  const { onKeyDown } = useTreeKeyboard(
    api,
    onActivate !== undefined,
    elements,
  )

  if (api.shape.byId.size === 0) {
    return <>{emptyState ?? <p className="text-sm text-muted-foreground">{t('org.empty')}</p>}</>
  }

  return (
    <div className={className}>
      {api.breadcrumb
        ? (renderBreadcrumb?.(api.breadcrumb) ?? (
            <OrgBreadcrumbs context={api.breadcrumb} labelOf={labelOf} />
          ))
        : null}

      {/* Полотно: дерево прокручивается внутри него в обе стороны, а не тащит
          за собой страницу. Ему же дерево поручает держать раскрытый узел на
          месте экрана — см. `org-tree.css` и `use-tree-motion.ts`. */}
      <div ref={bindViewport} className="org-tree-viewport">
        <div className="org-tree-canvas">
          <ul
            ref={root}
            role="tree"
            aria-label={ariaLabel}
            onKeyDown={onKeyDown}
            className="org-tree-root"
          >
            {api.roots.map((id, index) => (
              <OrgTreeNodeView
                key={id}
                id={id}
                depth={0}
                position={index + 1}
                setSize={api.roots.length}
                api={api}
                labelOf={labelOf}
                cardOf={cardOf}
                renderNode={renderNode}
                renderActions={renderActions}
                renderExtraDetails={renderExtraDetails}
                onActivate={onActivate ? activate : undefined}
                register={register}
              />
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
