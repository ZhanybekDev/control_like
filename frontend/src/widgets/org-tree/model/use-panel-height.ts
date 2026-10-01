import { useCallback, useEffect, useState, type RefObject } from 'react'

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
 * которой полотно находит движение (`use-tree-motion.ts`), и сохраняет его в
 * состоянии — наблюдателю нужен сам элемент, а не ссылка на него.
 *
 * Перемер — при смене размера окна (от ширины зависит, переносится ли
 * заголовок) и при смене высоты любого из предков. Второе обязательно: блок
 * над полотном появляется позже него — список «без должности» приезжает своим
 * запросом, — полотно съезжает вниз, а отступ остаётся прежним, и высота
 * `calc(100dvh - отступ)` перестаёт помещаться в экран.
 *
 * Наблюдают именно ПРЕДКОВ, а не страницу и не само полотно. Страница не
 * годится: оболочка держит `body` в `min-h-dvh`, его размер от содержимого не
 * зависит, и наблюдатель на нём молчит (проверено в браузере). Полотно тоже:
 * от блока, вставленного над ним, оно лишь съезжает вниз, а размера не меняет
 * — как раз в этом и состоит ошибка, которую здесь чинят. Высоту набирает
 * цепочка между полотном и оболочкой, поэтому смотрят на неё целиком: где
 * именно появится блок — забота страницы, а не виджета.
 */
export function usePanelHeight(
  viewportRef: RefObject<HTMLElement | null>,
): (element: HTMLElement | null) => void {
  const [panel, setPanel] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (panel === null) return
    const remeasure = () => {
      measure(panel)
    }
    window.addEventListener('resize', remeasure)
    const watcher = new ResizeObserver(remeasure)
    for (
      let ancestor = panel.parentElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      watcher.observe(ancestor)
    }
    return () => {
      window.removeEventListener('resize', remeasure)
      watcher.disconnect()
    }
  }, [panel])

  return useCallback(
    (element: HTMLElement | null) => {
      viewportRef.current = element
      setPanel(element)
      if (element !== null) measure(element)
    },
    [viewportRef],
  )
}
