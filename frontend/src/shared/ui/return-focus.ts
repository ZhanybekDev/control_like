import { useCallback, useRef } from 'react'

/**
 * Куда вернуть фокус, когда закроется наложение без триггера.
 *
 * Radix возвращает фокус на триггер. У диалога или поповера, которым управляют
 * из кода, триггера нет — его роль играет пункт меню или карточка, и к моменту
 * закрытия Radix возвращать некуда: фокус уезжает в `body`, и человек,
 * работавший с клавиатуры, теряет место на странице. Хук запоминает элемент, с
 * которого ушли, и возвращает фокус ему, если тот ещё жив.
 *
 * Свойства навешиваются на содержимое: `<DialogContent {...useReturnFocus()} />`.
 */
export function useReturnFocus(): {
  onOpenAutoFocus: () => void
  onCloseAutoFocus: (event: Event) => void
} {
  const opener = useRef<HTMLElement | null>(null)

  const onOpenAutoFocus = useCallback(() => {
    const active = document.activeElement
    opener.current =
      active instanceof HTMLElement && active !== document.body ? active : null
  }, [])

  const onCloseAutoFocus = useCallback((event: Event) => {
    const target = opener.current
    // Элемент мог исчезнуть вместе с перерисовкой дерева — возвращать некуда,
    // и пусть Radix делает то, что умеет сам.
    if (target === null || !target.isConnected) return
    event.preventDefault()
    target.focus()
  }, [])

  return { onOpenAutoFocus, onCloseAutoFocus }
}
