import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/** Сколько едет карточка на новое место. Дольше — и раскрытие кажется вязким. */
const DURATION_MS = 260
const EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
/** Сдвиг меньше пикселя — это округление, а не переезд. */
const MIN_SHIFT_PX = 1
/** Зазор справа от раскрытой ветки, чтобы она не липла к краю. */
const REVEAL_MARGIN_PX = 24
/**
 * Сколько после раскрытия узел ещё держится на месте при перестроениях без
 * него самого. Метрики детей приезжают в первые сотни миллисекунд и меняют
 * высоты; секунды с запасом хватает, а дальше человек мог уйти смотреть
 * другое, и двигать ему экран было бы уже самоуправством.
 */
const HOLD_WINDOW_MS = 1500

interface Point {
  x: number
  y: number
}

/** Место узла в раскладке: левый верхний угол и высота. */
interface Box extends Point {
  height: number
}

/**
 * Плавное перестроение дерева приёмом FLIP — вокруг узла, который раскрыли.
 *
 * Карточка родителя стоит по центру своих детей, поэтому раскрытие двигает в
 * раскладке и её саму, и всё, что выше и ниже. Человек нажал на карточку и
 * смотрит на неё — значит, на экране должна остаться на месте именно она, а
 * разъехаться должны соседи. Для этого страница прокручивается ровно на сдвиг
 * раскрытого узла (`held`), и переезд остальных считается уже относительно
 * этой прокрутки: узел-якорь получает нулевой переезд, узлы выше уезжают
 * вверх, узлы ниже — вниз, дети расходятся от его линии в обе стороны.
 *
 * Сам переезд — старый приём без библиотек: замерить, где узлы были (First),
 * дать браузеру разложить их заново (Last), сдвинуть их обратно
 * трансформацией (Invert) и отпустить (Play). Считается это в
 * `useLayoutEffect`, то есть после перестроения DOM, но до кадра: увидеть
 * промежуточное состояние человек не успевает. Раскладку никто не трогает —
 * двигаются только трансформации, поэтому связи, нарисованные
 * псевдоэлементами, остаются на своих местах.
 *
 * Держится только узел, который человек раскрыл или свернул сам. Подгрузка
 * корней и раскрытие по умолчанию никого не держат: там дерево ещё только
 * появляется, и ему место — от верха полотна, а не вокруг случайной карточки.
 *
 * Перестроения приходят чаще, чем длится переезд: раскрыл ветку — карточки
 * поехали, через сотню миллисекунд приехали метрики детей — и раскладка
 * поменялась снова. Поэтому «где узел стоит» меряется по раскладке, без
 * трансформаций (`layoutPoint`), а «где он сейчас виден» — по его текущей
 * трансформации. Новый переезд начинается ровно с видимой точки, и
 * прерванный не даёт скачка. Якорем при этом остаётся прежний узел: второе
 * перестроение — продолжение того же раскрытия.
 */
export function useTreeMotion(
  root: RefObject<HTMLElement | null>,
  /** Полотно: прокручивается в обе стороны, в нём и держится якорь. */
  viewport: RefObject<HTMLElement | null>,
  elements: RefObject<Map<number, HTMLElement>>,
  /** Список видимых узлов: меняется он — меняется и раскладка. */
  visibleIds: readonly number[],
  /** Чей это ребёнок: так появившиеся узлы сверяются с раскрытым. */
  parentOf: (id: number) => number | null,
  /** Кого человек раскрыл или свернул последним. */
  lastToggled: RefObject<number | null>,
): void {
  const previous = useRef(new Map<number, Box>())
  /** Родители узлов на прошлом замере: свёрнутого узла в дереве уже нет. */
  const previousParents = useRef(new Map<number, number | null>())
  /** Узел, который держится на месте экрана, пока его ветка перестраивается. */
  const anchor = useRef<number | null>(null)
  /** До какого момента якорь держится и при перестроениях без него. */
  const holdUntil = useRef(0)
  /** Отложенная доводка полотна до раскрытой колонки. */
  const reveal = useRef(0)

  useEffect(() => {
    return () => {
      window.clearTimeout(reveal.current)
    }
  }, [])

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
    const next = new Map<number, Box>()
    for (const [id, element] of elements.current) {
      next.set(id, {
        ...layoutPoint(element, container),
        height: element.offsetHeight,
      })
    }
    previous.current = next

    const parentsBefore = previousParents.current
    const parents = new Map(visibleIds.map((id) => [id, parentOf(id)]))
    previousParents.current = parents

    // Первый заход — не раскрытие, а появление дерева: держать нечего, а
    // полотно надо подвести к нему, иначе в окне будет один запас.
    if (before.size === 0) {
      revealTop(viewport.current, container)
      return
    }

    const appeared = visibleIds.filter((id) => next.has(id) && !before.has(id))
    const vanished = [...before.keys()].filter((id) => !next.has(id))
    const toggled = lastToggled.current
    const now = performance.now()
    if (appeared.length > 0 || vanished.length > 0) {
      // Раскрыли или свернули. Якорь — раскрытый узел, но только если это
      // его дети пришли или ушли: подгрузка корней по умолчанию тоже меняет
      // состав, а держать при ней некого.
      const own =
        toggled !== null &&
        (appeared.some((id) => parents.get(id) === toggled) ||
          vanished.some((id) => parentsBefore.get(id) === toggled))
      anchor.current = own ? toggled : null
      holdUntil.current = own ? now + HOLD_WINDOW_MS : 0
    } else if (
      toggled !== null &&
      before.get(toggled)?.height !== next.get(toggled)?.height
    ) {
      // Поменялась высота самой нажатой карточки: в ней появился или пропал
      // скелетон загрузки. Это первый кадр раскрытия, а не чужое перестроение.
      anchor.current = toggled
    } else if (now > holdUntil.current) {
      // Поменялись только высоты, и давно после раскрытия: это уже не его
      // продолжение.
      anchor.current = null
    }

    const held = holdInPlace(container, anchor.current, before, next)

    if (animated) {
      for (const [id, to] of next) {
        const from = before.get(id)
        // Узла раньше не было — он появляется, а не переезжает: вход рисует CSS.
        if (from === undefined) continue
        const element = elements.current.get(id)
        if (element === undefined) continue

        // Недоигранный прежний переезд — это текущая трансформация самого
        // узла. Новый переезд начинается с той же видимой точки, поэтому она
        // входит в стартовый сдвиг. Только своя: вход уровня (`translate` на
        // предке) никто не снимает, и учитывать его значило бы сдвинуть узел
        // дважды.
        const { m41: seenX, m42: seenY } = new DOMMatrixReadOnly(
          getComputedStyle(element).transform,
        )
        const dx = from.x - to.x + seenX
        const dy = from.y - to.y + held + seenY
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
    }

    const revealed = appeared[0]
    if (revealed === undefined) return

    if (!animated) {
      const shift = hiddenWidth(viewport.current, elements.current.get(revealed))
      if (shift > 0) viewport.current?.scrollBy({ left: shift })
      return
    }

    // Прокрутка ждёт, пока карточки доедут. Одновременно эти два движения не
    // уживаются: пока идёт переезд, браузер каждый кадр пересчитывает область
    // прокрутки под трансформации и обрывает плавную прокрутку на первом же
    // кадре — проверено, доезжает ноль пикселей из трёхсот.
    //
    // Таймер живёт в ссылке, а не в очистке эффекта: очистка срабатывает на
    // каждое перестроение, а метрики детей приезжают раньше, чем карточки
    // доедут, — и доводка отменялась бы, так и не начавшись. Меряется тоже
    // потом: за эти миллисекунды колонка успевает подрасти.
    window.clearTimeout(reveal.current)
    reveal.current = window.setTimeout(() => {
      const shift = hiddenWidth(viewport.current, elements.current.get(revealed))
      if (shift > 0) {
        viewport.current?.scrollBy({ left: shift, behavior: 'smooth' })
      }
    }, DURATION_MS)
  }, [root, viewport, elements, visibleIds, parentOf, lastToggled])
}

/**
 * Подводит полотно к дереву: над деревом лежит запас в высоту окна, и без
 * этого первый кадр показал бы пустоту.
 *
 * Дерево короче окна ставится по центру, а не к верхнему краю: у верхнего
 * узла тогда есть куда раскрыться вверх, не уходя за край. Дерево выше окна
 * показывается с начала — середина у него ничем не примечательна.
 */
function revealTop(panel: HTMLElement | null, tree: HTMLElement): void {
  if (panel === null) return
  const room = Math.max(panel.clientHeight - tree.offsetHeight, 0)
  panel.scrollTop = tree.offsetTop - room / 2
}

/**
 * Прокручивает полотно так, чтобы якорь остался на прежнем месте экрана.
 *
 * На месте держится середина карточки, а не верх: пока грузятся дети,
 * карточка на миг вырастает скелетоном, и верх с серединой расходятся. Верх
 * бы при этом уехал вверх и утащил за собой всё дерево на полкарточки, а
 * середина стоит — карточка просто раздаётся в обе стороны.
 *
 * Возвращает, на сколько прокрутка на самом деле сдвинулась: у края полотна
 * ход может кончиться раньше, и остаток якорь всё-таки проедет — плавно, как
 * все остальные. Ноль, когда держать некого или нечего.
 */
function holdInPlace(
  container: HTMLElement,
  anchor: number | null,
  before: ReadonlyMap<number, Box>,
  next: ReadonlyMap<number, Box>,
): number {
  if (anchor === null) return 0
  const from = before.get(anchor)
  const to = next.get(anchor)
  if (from === undefined || to === undefined) return 0
  const shift = to.y + to.height / 2 - (from.y + from.height / 2)
  if (Math.abs(shift) < MIN_SHIFT_PX) return 0

  const scroller = verticalScroller(container)
  const was = scroller.scrollTop
  scroller.scrollTop = was + shift
  return scroller.scrollTop - was
}

/**
 * Кто прокручивает дерево по вертикали: ближайший предок с прокруткой, а без
 * такого — сама страница.
 */
function verticalScroller(element: HTMLElement): Element {
  let cursor = element.parentElement
  while (cursor !== null) {
    const overflow = getComputedStyle(cursor).overflowY
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      cursor.scrollHeight > cursor.clientHeight
    ) {
      return cursor
    }
    cursor = cursor.parentElement
  }
  return document.scrollingElement ?? document.documentElement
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
