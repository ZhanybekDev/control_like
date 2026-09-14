import { useCallback, useEffect, type RefObject } from 'react'

/** Переменная, из которой `org-tree.css` вычитает отступ полотна сверху. */
const PANEL_TOP_PROPERTY = '--org-panel-top'

function measure(panel: HTMLElement): void {
  const top = panel.getBoundingClientRect().top + window.scrollY
  panel.style.setProperty(PANEL_TOP_PROPERTY, `${top}px`)
}

/**
 * Сообщает полотну, где оно начинается на странице.
 *
 * Полотно тянется до низа экрана: `height: calc(100dvh - отступ сверху)`. Сам
 * отступ — шапка, заголовок, вкладки, фильтр месяца — в CSS неизвестен, а
 * записать его числом значило бы ломать высоту полотна при каждой правке
 * страницы.
 *
 * Возвращает `ref`-колбэк, а не вешает эффект: полотно появляется не вместе с
 * деревом, а вместе с первым узлом — до него дерево показывает заглушку, и
 * эффект на пустой ссылке отработал бы вхолостую. Колбэк же зовут ровно в
 * момент появления элемента. Он и заполняет общую ссылку `viewport`, по
 * которой полотно находит движение (`use-tree-motion.ts`). Перемер — при
 * смене размера окна: от ширины зависит, переносится ли заголовок.
 */
export function usePanelHeight(
  viewportRef: RefObject<HTMLElement | null>,
): (element: HTMLElement | null) => void {
  useEffect(() => {
    const onResize = () => {
      if (viewportRef.current !== null) measure(viewportRef.current)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
    }
  }, [viewportRef])

  return useCallback(
    (element: HTMLElement | null) => {
      viewportRef.current = element
      if (element !== null) measure(element)
    },
    [viewportRef],
  )
}
