import { useLayoutEffect, useRef, type RefObject } from 'react'

/** Сколько едет карточка на новое место. Дольше — и раскрытие кажется вязким. */
const DURATION_MS = 260
const EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
/** Сдвиг меньше пикселя — это округление, а не переезд. */
const MIN_SHIFT_PX = 1
/** Зазор справа от раскрытой ветки, чтобы она не липла к краю. */
const REVEAL_MARGIN_PX = 24

interface Point {
  x: number
  y: number
}

/**
 * Плавное перестроение дерева приёмом FLIP.
 *
 * Раскрытие ветки сдвигает половину дерева, и без анимации это выглядит как
 * подмена кадра: человек теряет из виду карточку, на которую смотрел. Приём
 * старый и обходится без библиотек: замерить, где узлы были (First), дать
 * браузеру разложить их заново (Last), сдвинуть их обратно трансформацией
 * (Invert) и отпустить (Play).
 *
 * Считается это в `useLayoutEffect`, то есть после перестроения DOM, но до
 * кадра: увидеть промежуточное состояние человек не успевает. Раскладку никто
 * не трогает — двигаются только трансформации, поэтому связи, нарисованные
 * псевдоэлементами, остаются на своих местах.
 */
export function useTreeMotion(
  root: RefObject<HTMLElement | null>,
  /** Обёртка с горизонтальной прокруткой: в неё доводится раскрытая ветка. */
  viewport: RefObject<HTMLElement | null>,
  elements: RefObject<Map<number, HTMLElement>>,
  /** Список видимых узлов: меняется он — меняется и раскладка. */
  visibleIds: readonly number[],
): void {
  const previous = useRef(new Map<number, Point>())

  useLayoutEffect(() => {
    const container = root.current
    if (container === null) return

    // Координаты относительно самого дерева, а не окна: иначе прокрутка между
    // двумя замерами превратилась бы в мнимый переезд каждого узла.
    const origin = container.getBoundingClientRect()
    const next = new Map<number, Point>()
    for (const [id, element] of elements.current) {
      const box = element.getBoundingClientRect()
      next.set(id, { x: box.left - origin.left, y: box.top - origin.top })
    }

    const before = previous.current
    previous.current = next

    // Человек мог попросить систему не анимировать ничего; в jsdom Web
    // Animations нет вовсе, и тест на этом падал бы не по делу.
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animated = typeof Element.prototype.animate === 'function' && smooth

    if (animated) {
      for (const [id, to] of next) {
        const from = before.get(id)
        // Узла раньше не было — он появляется, а не переезжает: вход рисует CSS.
        if (from === undefined) continue
        const dx = from.x - to.x
        const dy = from.y - to.y
        if (Math.abs(dx) < MIN_SHIFT_PX && Math.abs(dy) < MIN_SHIFT_PX) continue
        elements.current.get(id)?.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
          { duration: DURATION_MS, easing: EASING },
        )
      }
    }

    // Первый заход — не раскрытие, а появление дерева: доводить нечего.
    if (before.size === 0) return
    const appeared = visibleIds.find((id) => next.has(id) && !before.has(id))
    if (appeared === undefined) return
    const shift = hiddenWidth(viewport.current, elements.current.get(appeared))
    if (shift <= 0) return

    if (!animated) {
      viewport.current?.scrollBy({ left: shift })
      return
    }

    // Прокрутка ждёт, пока карточки доедут. Одновременно эти два движения не
    // уживаются: пока идёт переезд, браузер каждый кадр пересчитывает область
    // прокрутки под трансформации и обрывает плавную прокрутку на первом же
    // кадре — проверено, доезжает ноль пикселей из трёхсот.
    const timer = window.setTimeout(() => {
      viewport.current?.scrollBy({ left: shift, behavior: 'smooth' })
    }, DURATION_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [root, viewport, elements, visibleIds])
}

/**
 * Насколько узел не помещается справа.
 *
 * Вбок дерево растёт быстрее, чем ширина экрана: на четвёртом уровне новая
 * колонка появляется за краем, и нажатие выглядит так, будто ничего не
 * произошло. Ноль означает «видно и так» — прокручивать назад, отбирая у
 * человека то, на что он смотрел, хуже, чем не делать ничего.
 */
function hiddenWidth(
  viewport: HTMLElement | null,
  target: HTMLElement | undefined,
): number {
  if (viewport === null || target === undefined) return 0
  if (typeof viewport.scrollBy !== 'function') return 0

  return (
    target.getBoundingClientRect().right -
    viewport.getBoundingClientRect().right +
    REVEAL_MARGIN_PX
  )
}
