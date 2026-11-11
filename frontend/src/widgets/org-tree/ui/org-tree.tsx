import { useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useMediaQuery } from '@/shared/lib'
import { useNodeRegistry } from '../model/use-node-registry'
import { useOrgTree } from '../model/use-org-tree'
import { usePanelHeight } from '../model/use-panel-height'
import { useTreeKeyboard } from '../model/use-tree-keyboard'
import { useTreeLayout } from '../model/use-tree-layout'
import { useTreeZoom } from '../model/use-tree-zoom'
import type {
  OrgCardData,
  OrgNodeContext,
  OrgTreeNode,
  OrgTreeProps,
} from '../model/types'
import { OrgBreadcrumbs } from './org-breadcrumbs'
import { OrgTreeControls } from './org-tree-controls'
import { OrgTreeNodeView } from './org-tree-node'
import './org-tree.css'

/**
 * С какой ширины дерево лежит на полотне, а не разворачивается в список.
 *
 * Тот же порог, что `md` у Tailwind: карточка по умолчанию получает свою
 * ширину в 352 пикселя ровно с него (`md:w-88` в `org-node-card.tsx`), и два
 * разных порога дали бы полосу экранов, где список идёт карточками для
 * полотна.
 */
export const CANVAS_MEDIA_QUERY = '(min-width: 768px)'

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
 * Дерево оргструктуры: растёт сверху вниз на полотне с панорамой и
 * масштабом — вершина наверху, подчинённые рядами под ней.
 *
 * Разметка — вложенные `ul` / `li` с ролями дерева, как у обычного списка;
 * места веткам считает `use-tree-layout` («аккуратное дерево», родитель по
 * центру детей) и записывает CSS-переменными, связи — рамки на
 * псевдоэлементах (`org-tree.css`). Полотно (`use-tree-zoom`) двигает и
 * масштабирует холст трансформацией. Узлы не перетаскиваются — графовый
 * редактор со своими узлами и фокусом здесь заменил бы дерево с ролями на
 * набор прямоугольников.
 *
 * На узком экране полотна нет: дерево разворачивается в список с отступом.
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
  const canvas = useRef<HTMLDivElement>(null)
  const links = useRef<SVGPathElement>(null)
  const { register, elements } = useNodeRegistry()
  const bindViewport = usePanelHeight(viewport)
  const wideScreen = useMediaQuery(CANVAS_MEDIA_QUERY)
  const onCanvas = props.layout === 'canvas' || wideScreen
  // Полотно есть только вместе с деревом: до первого узла показана заглушка,
  // и окна с холстом в разметке нет.
  const layoutEnabled = onCanvas && api.shape.byId.size > 0
  const zoom = useTreeZoom(viewport, canvas, layoutEnabled)
  useTreeLayout({
    root,
    elements,
    roots: api.roots,
    visibleIds: api.visibleIds,
    shape: api.shape,
    lastToggled: api.lastToggled,
    zoom,
    enabled: layoutEnabled,
    links,
    stackLeaves: props.stackLeaves ?? false,
  })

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

      {/* Полотно: окно ловит жесты и обрезает, холст внутри едет и
          масштабируется. Оно же держит раскрытый узел на месте экрана — см.
          `use-tree-layout.ts`. */}
      <div
        ref={bindViewport}
        className="org-tree-viewport"
        data-layout={onCanvas ? 'canvas' : 'list'}
      >
        <div ref={canvas} className="org-tree-canvas">
          {onCanvas ? (
            <svg className="org-tree-links" aria-hidden="true">
              <path ref={links} />
            </svg>
          ) : null}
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
        {onCanvas ? <OrgTreeControls zoom={zoom} /> : null}
      </div>
    </div>
  )
}
