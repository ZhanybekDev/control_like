import { useCallback, useRef, type RefObject } from 'react'

export interface NodeRegistry {
  /** Разметка узла отдаёт сюда свой элемент; `null` — узел размонтирован. */
  register: (id: number, element: HTMLElement | null) => void
  elements: RefObject<Map<number, HTMLElement>>
}

/**
 * Живые элементы узлов — одна карта на всё дерево.
 *
 * Нужна двоим сразу: клавиатуре, чтобы перевести настоящий фокус на соседа, и
 * анимации переезда, чтобы замерить, где узел стоял до перестроения. Два
 * независимых реестра означали бы две подписки `ref` на каждом узле и два
 * набора расхождений, когда один из них отстанет.
 */
export function useNodeRegistry(): NodeRegistry {
  const elements = useRef(new Map<number, HTMLElement>())

  const register = useCallback((id: number, element: HTMLElement | null) => {
    if (element === null) elements.current.delete(id)
    else elements.current.set(id, element)
  }, [])

  return { register, elements }
}
