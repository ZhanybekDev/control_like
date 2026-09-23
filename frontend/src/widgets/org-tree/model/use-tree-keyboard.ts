import { useCallback, type KeyboardEvent } from 'react'
import type { NodeRegistry } from './use-node-registry'
import type { OrgTreeApi } from './use-org-tree'

/**
 * Обход дерева с клавиатуры по образцу WAI-ARIA (шаблон `tree`).
 *
 * Раскладка ролей и клавиш здесь не выдумана: ↑ и ↓ идут по ВИДИМЫМ узлам
 * (свёрнутая ветка пропускается целиком), → раскрывает свёрнутый узел и только
 * потом, на втором нажатии, спускается к первому ребёнку, ← наоборот
 * сворачивает или поднимается к родителю. Home и End прыгают к первому и
 * последнему видимому.
 *
 * Фокус переносится настоящий, а не `aria-activedescendant`: последний
 * ненадёжен в VoiceOver на macOS и iOS, и ровно поэтому в шаблоне дерева
 * рекомендован «блуждающий tabindex».
 */
export function useTreeKeyboard<T>(
  api: OrgTreeApi<T>,
  /**
   * Есть ли у дерева собственное действие на узле.
   *
   * От этого зависит, что делает Enter. Если действие есть — жмём тот же самый
   * элемент, по которому кликают мышью: собрать контекст узла второй раз здесь
   * значило бы завести вторую версию той же логики. Если действия нет —
   * раскрываем узел, потому что больше на нём делать нечего.
   */
  hasActivate: boolean,
  /** Живые элементы узлов: фокус переносится на настоящий DOM-элемент. */
  elements: NodeRegistry['elements'],
) {
  const moveTo = useCallback(
    (id: number | undefined) => {
      if (id === undefined) return
      api.setActiveId(id)
      // Без прокрутки: окно полотна обрезает, а не прокручивает, и показать узел
      // — забота полотна. Иначе браузер прокрутил бы страницу к его месту.
      elements.current.get(id)?.focus({ preventScroll: true })
    },
    [api, elements],
  )

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const current = api.activeId
      if (current === null) return
      const order = api.visibleIds
      const index = order.indexOf(current)
      if (index === -1) return

      const children = api.shape.childrenOf.get(current) ?? []
      const hasChildren =
        children.length > 0 || (api.shape.byId.get(current)?.childCount ?? 0) > 0

      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault()
          moveTo(order[index + 1])
          return
        case 'ArrowUp':
          event.preventDefault()
          moveTo(order[index - 1])
          return
        case 'ArrowRight':
          event.preventDefault()
          if (hasChildren && !api.isExpanded(current)) api.toggle(current)
          else moveTo(children[0])
          return
        case 'ArrowLeft':
          event.preventDefault()
          if (hasChildren && api.isExpanded(current)) api.toggle(current)
          else moveTo(api.shape.parentOf.get(current) ?? undefined)
          return
        case 'Home':
          event.preventDefault()
          moveTo(order[0])
          return
        case 'End':
          event.preventDefault()
          moveTo(order[order.length - 1])
          return
        case 'Enter':
        case ' ':
          event.preventDefault()
          if (hasActivate) elements.current.get(current)?.click()
          else if (hasChildren) api.toggle(current)
          return
        default:
      }
    },
    [api, moveTo, hasActivate, elements],
  )

  return { onKeyDown }
}
