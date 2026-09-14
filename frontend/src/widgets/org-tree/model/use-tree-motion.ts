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
 *
 * Перестроения приходят чаще, чем длится переезд: раскрыл ветку — карточки
 * поехали, через сотню миллисекунд приехали метрики детей — и раскладка
 * поменялась снова. Поэтому «где узел стоит» меряется по раскладке, без
 * трансформаций (`layoutPoint`), а «где он сейчас виден» — по его текущей
 * трансформации. Новый переезд начинается ровно с видимой точки, и
 * прерванный не даёт скачка.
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

    // Человек мог попросить систему не анимировать ничего; в jsdom Web
    // Animations нет вовсе, и тест на этом падал бы не по делу.
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animated = typeof Element.prototype.animate === 'function' && smooth

    // Координаты относительно корня дерева и по раскладке, а не по экрану:
    // прокрутка между двумя замерами превратилась бы в мнимый переезд каждого
    // узла, а недоигранная трансформация — в ложное место назначения.
    const before = previous.current
    const next = new Map<number, Point>()

    for (const [id, element] of elements.current) {
      const to = layoutPoint(element, container)
      next.set(id, to)
      if (!animated) continue
      const from = before.get(id)
      // Узла раньше не было — он появляется, а не переезжает: вход рисует CSS.
      if (from === undefined) continue

      // Недоигранный прежний переезд — это текущая трансформация самого узла.
      // Новый переезд начинается с той же видимой точки, поэтому она входит в
      // стартовый сдвиг. Только своя: вход уровня (`translate` на предке)
      // никто не снимает, и учитывать его значило бы сдвинуть узел дважды.
      const { m41: seenX, m42: seenY } = new DOMMatrixReadOnly(
        getComputedStyle(element).transform,
      )
      const dx = from.x - to.x + seenX
      const dy = from.y - to.y + seenY
      // Прежний переезд снимается до начала нового: две трансформации на
      // одном узле не складываются, а перебивают друг друга, и когда новая
      // закончится раньше старой, узел прыгнет назад.
      for (const running of element.getAnimations()) running.cancel()
      if (Math.abs(dx) < MIN_SHIFT_PX && Math.abs(dy) < MIN_SHIFT_PX) continue
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: DURATION_MS, easing: EASING },
      )
    }

    previous.current = next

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
 * Где узел стоит по раскладке — относительно корня дерева и без учёта
 * трансформаций, своих и предков.
 *
 * `offsetTop` / `offsetLeft` считаются по боксам раскладки и не знают ни о
 * `transform`, ни о `translate`; `getBoundingClientRect` знает о них всё. Это
 * и делает первое мерой «где место», а второе — мерой «где видно». Цепочка
 * `offsetParent` идёт по веткам и уровням дерева: каждый из них
 * позиционирован ради линий связей, поэтому упирается ровно в корень.
 */
function layoutPoint(element: HTMLElement, root: HTMLElement): Point {
  let x = 0
  let y = 0
  let cursor: Element | null = element
  while (cursor instanceof HTMLElement && cursor !== root) {
    x += cursor.offsetLeft
    y += cursor.offsetTop
    cursor = cursor.offsetParent
  }
  return { x, y }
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
