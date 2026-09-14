import { useCallback, useEffect, useRef, type RefObject } from 'react'

/**
 * Переменная, по которой линии связей находят середину карточки.
 *
 * Читается в `org-tree.css` с ветки (`li`), внутри которой стоит узел: там
 * рисуются и отрезок к самой карточке, и вертикаль к соседям. Пишется в
 * пикселях — половина высоты узла.
 */
const ANCHOR_PROPERTY = '--org-anchor'

export interface NodeRegistry {
  /** Разметка узла отдаёт сюда свой элемент; `null` — узел размонтирован. */
  register: (id: number, element: HTMLElement | null) => void
  elements: RefObject<Map<number, HTMLElement>>
}

/**
 * Живые элементы узлов — одна карта на всё дерево.
 *
 * Нужна троим сразу: клавиатуре, чтобы перевести настоящий фокус на соседа;
 * анимации переезда, чтобы замерить, где узел стоял до перестроения; и линиям
 * связей, которым нужна середина каждой карточки. Три независимых реестра
 * означали бы три подписки `ref` на каждом узле и три набора расхождений,
 * когда один из них отстанет.
 *
 * Середину карточки CSS сам узнать не может: линия к ней рисуется на ветке и
 * на уровне, а не на самой карточке, и высота карточки им недоступна —
 * `50%` там означало бы половину всего поддерева. Поэтому одна `ResizeObserver`
 * на дерево пишет половину высоты каждого узла в `--org-anchor` его ветки, а
 * дальше линии считает движок вёрстки, как и всё остальное.
 */
export function useNodeRegistry(): NodeRegistry {
  const elements = useRef(new Map<number, HTMLElement>())
  const observer = useRef<ResizeObserver | null>(null)

  useEffect(() => {
    // jsdom наблюдателя не знает; линии там всё равно никто не видит.
    if (typeof ResizeObserver !== 'function') return

    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const node = entry.target
        if (!(node instanceof HTMLElement)) continue
        // Узел стоит прямо в своей ветке — см. `org-tree-node.tsx`.
        node.parentElement?.style.setProperty(
          ANCHOR_PROPERTY,
          `${node.offsetHeight / 2}px`,
        )
      }
    })
    // Узлы регистрируются из `ref` при коммите, раньше этого эффекта: всё,
    // что уже на месте, берётся под наблюдение здесь.
    for (const element of elements.current.values()) resize.observe(element)
    observer.current = resize

    return () => {
      resize.disconnect()
      observer.current = null
    }
  }, [])

  const register = useCallback((id: number, element: HTMLElement | null) => {
    if (element === null) {
      const previous = elements.current.get(id)
      if (previous !== undefined) observer.current?.unobserve(previous)
      elements.current.delete(id)
      return
    }
    elements.current.set(id, element)
    observer.current?.observe(element)
  }, [])

  return { register, elements }
}
