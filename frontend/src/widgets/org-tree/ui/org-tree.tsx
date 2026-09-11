import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useOrgTree } from '../model/use-org-tree'
import { useTreeKeyboard } from '../model/use-tree-keyboard'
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
 * Дерево оргструктуры: пирамида сверху вниз.
 *
 * Раскладка — обычный DOM: уровень это flex-строка, связи — рамки на
 * псевдоэлементах (см. `org-tree.css`). Ни canvas, ни SVG, ни расчёта координат
 * в JavaScript: узлы не перетаскиваются, а значит вся работа, ради которой
 * берут графовые библиотеки, здесь не нужна.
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
    renderBreadcrumb,
    onActivate,
    emptyState,
    ariaLabel,
    className,
  } = props

  const api = useOrgTree(props)

  const activate = useCallback(
    (context: OrgNodeContext<T>) => onActivate?.(context),
    [onActivate],
  )

  const { onKeyDown, register } = useTreeKeyboard(api, onActivate !== undefined)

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

      {/* Прокрутка живёт в своей обёртке: широкий уровень не должен тащить
          вбок всю страницу. */}
      <div className="overflow-x-auto pb-2">
        <ul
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
              onActivate={onActivate ? activate : undefined}
              register={register}
            />
          ))}
        </ul>
      </div>
    </div>
  )
}
