import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { select } from 'd3-selection'
import {
  zoom,
  zoomTransform,
  ZoomTransform,
  type D3ZoomEvent,
  type ZoomBehavior,
} from 'd3-zoom'
import { ZERO_INSET, type Inset, type Size } from './layout'

export const MIN_SCALE = 0.25
export const MAX_SCALE = 2
/** Шаг кнопок «+» и «−». */
const SCALE_STEP = 1.25
/** Отступ от края окна при вписывании, первом показе и доводке. */
export const VIEW_MARGIN_PX = 24
/** Колесо мыши в Firefox шлёт строки, а не пиксели. */
const LINE_PX = 16

/** Атрибут холста, включающий переход трансформации (`org-tree.css`). */
const SMOOTH_ATTRIBUTE = 'data-smooth'
/** Атрибут окна на время перетаскивания — для курсора. */
const DRAGGING_ATTRIBUTE = 'data-dragging'
/** Ветка дерева вокруг элемента, получившего фокус, — по роли. */
const BRANCH_SELECTOR = '[role="treeitem"]'

/**
 * Трансформация для CSS.
 *
 * Собственный `toString()` у трансформации есть, но он для атрибута SVG:
 * `translate(69,24)` — без единиц. CSS такую запись молча отбрасывает, и холст
 * просто не двигается, хотя библиотека считает, что подвинулся.
 */
function cssTransform(transform: ZoomTransform): string {
  return `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`
}

export type Extent = [[number, number], [number, number]]

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface TreeZoom {
  /** Текущая трансформация: координаты дерева → координаты окна. */
  current: () => ZoomTransform
  /** Размер окна, в которое вписано полотно. */
  viewport: () => Size
  /**
   * Установить трансформацию. `smooth` — с тем же переходом, каким едут
   * карточки: так удержание узла и переезд соседей идут в одном ритме.
   */
  set: (next: ZoomTransform, smooth: boolean) => void
  /**
   * Сообщить габариты дерева и половины крайних карточек: от них зависят
   * границы панорамы и вписывание.
   */
  setWorld: (size: Size, inset: Inset) => void
  /**
   * Подвинуть полотно так, чтобы прямоугольник стал виден.
   *
   * Прямоугольник — в координатах дерева, а не окна. Экранные координаты во
   * время перехода показывают карточку на полпути, а сдвиг считается от
   * конечной трансформации: смешивать их значит промахиваться каждый раз,
   * когда по дереву идут стрелками быстрее, чем за 260 мс.
   */
  reveal: (rect: Rect) => void
  zoomIn: () => void
  zoomOut: () => void
  /** Вписать дерево в окно целиком, не увеличивая сверх 1:1. */
  fit: () => void
  /** Вернуть масштаб 1:1, не сдвигая точку в центре окна. */
  reset: () => void
  /** Масштаб для подписи на кнопке — внешнее хранилище для `useSyncExternalStore`. */
  subscribe: (listener: () => void) => () => void
  getScale: () => number
}

/**
 * Полотно с панорамой и масштабом на `d3-zoom`.
 *
 * Окно (`viewport`) ловит жесты, холст (`canvas`) получает трансформацию.
 * Колесо — панорама, как прокрутка списка; колесо с Ctrl или ⌘ и щипок на
 * трекпаде — масштаб к курсору; перетаскивание и два пальца — панорама.
 * Двойной клик библиотека по умолчанию превращает в увеличение; здесь он
 * отключён, потому что попадает по карточкам.
 *
 * Трансформация пишется на холст напрямую, минуя состояние React: во время
 * перетаскивания событий по несколько на кадр, и перерисовывать на каждое
 * дерево из десятков узлов незачем. Масштаб для подписи на кнопке отдаётся
 * подпиской — перерисовывается одна кнопка.
 *
 * Собственных ограничений два. Масштаб — от четверти до двух: мельче карточки
 * не читаются, крупнее в окно не помещается одна. Панорама — дерево не может
 * уйти из окна целиком (`keepInView`): библиотечное ограничение либо
 * прижимало бы дерево к краю, либо ставило его по центру, а центрирование
 * сдвинуло бы узел, который движение обязано держать на месте.
 */
export function useTreeZoom(
  viewport: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLElement | null>,
  /** Ложь — полотна нет (список на телефоне) или нечего показывать. */
  enabled: boolean,
): TreeZoom {
  const behavior = useRef<ZoomBehavior<HTMLElement, unknown> | null>(null)
  const world = useRef<Size>({ width: 0, height: 0 })
  const inset = useRef<Inset>(ZERO_INSET)
  const scale = useRef(1)
  const listeners = useRef(new Set<() => void>())

  /*
   * Набор действий создаётся ровно один раз состоянием без установщика.
   *
   * Не `useMemo`: тело замыкается на `ref.current`, и компилятор React
   * справедливо отказывается сохранять такую мемоизацию — зависимости он
   * выводит по обращениям к полям, а `current` меняется без перерисовки.
   * Пересобирать набор и не нужно: это замыкания над ссылками, живущие ровно
   * столько же, сколько дерево. А стабильность обязательна — набор стоит в
   * зависимостях раскладки, и новая ссылка на каждой отрисовке пересчитывала
   * бы дерево вхолостую.
   */
  const [api] = useState<TreeZoom>(() => {
    const current = (): ZoomTransform => {
      const panel = viewport.current
      return panel === null ? new ZoomTransform(1, 0, 0) : zoomTransform(panel)
    }
    const viewportSize = (): Size => {
      const panel = viewport.current
      return panel === null
        ? { width: 0, height: 0 }
        : { width: panel.clientWidth, height: panel.clientHeight }
    }
    const set = (next: ZoomTransform, smooth: boolean): void => {
      const panel = viewport.current
      const sheet = canvas.current
      const zooming = behavior.current
      if (panel === null || sheet === null || zooming === null) return
      const { width, height } = viewportSize()
      const constrained = keepInView(
        next,
        [
          [0, 0],
          [width, height],
        ],
        [
          [0, 0],
          [world.current.width, world.current.height],
        ],
        inset.current,
      )
      if (smooth) sheet.setAttribute(SMOOTH_ATTRIBUTE, '')
      else sheet.removeAttribute(SMOOTH_ATTRIBUTE)
      zooming.transform(select(panel), constrained)
    }
    /** Масштаб вокруг центра окна: точка под центром остаётся под центром. */
    const scaleAround = (factor: number): void => {
      const { width, height } = viewportSize()
      const before = current()
      const k = Math.min(MAX_SCALE, Math.max(MIN_SCALE, before.k * factor))
      const [cx, cy] = [width / 2, height / 2]
      const [px, py] = before.invert([cx, cy])
      set(new ZoomTransform(k, cx - px * k, cy - py * k), true)
    }

    return {
      current,
      viewport: viewportSize,
      set,
      setWorld: (size, halves) => {
        world.current = size
        inset.current = halves
        behavior.current?.translateExtent([
          [0, 0],
          [size.width, size.height],
        ])
      },
      reveal: (rect) => {
        const before = current()
        const shift = shiftToReveal(
          {
            left: before.applyX(rect.left),
            top: before.applyY(rect.top),
            right: before.applyX(rect.right),
            bottom: before.applyY(rect.bottom),
          },
          viewportSize(),
        )
        if (shift.x === 0 && shift.y === 0) return
        set(before.translate(shift.x / before.k, shift.y / before.k), true)
      },
      zoomIn: () => scaleAround(SCALE_STEP),
      zoomOut: () => scaleAround(1 / SCALE_STEP),
      fit: () => {
        const { width, height } = viewportSize()
        const tree = world.current
        if (tree.width === 0 || tree.height === 0) return
        const room = {
          width: width - VIEW_MARGIN_PX * 2,
          height: height - VIEW_MARGIN_PX * 2,
        }
        const k = Math.max(
          MIN_SCALE,
          Math.min(1, room.width / tree.width, room.height / tree.height),
        )
        set(
          new ZoomTransform(
            k,
            (width - tree.width * k) / 2,
            (height - tree.height * k) / 2,
          ),
          true,
        )
      },
      reset: () => scaleAround(1 / current().k),
      subscribe: (listener) => {
        listeners.current.add(listener)
        return () => {
          listeners.current.delete(listener)
        }
      },
      getScale: () => scale.current,
    }
  })

  // Слой рисования, а не побочный эффект: раскладка в своём `useLayoutEffect`
  // сразу ставит первый вид, а поставить его некуда, пока полотно не
  // подключено. Эффекты идут в порядке вызова хуков — полотно вызвано раньше
  // раскладки, значит к её ходу поведение уже на месте.
  useLayoutEffect(() => {
    const panel = viewport.current
    const sheet = canvas.current
    if (!enabled || panel === null || sheet === null) return

    const zooming = zoom<HTMLElement, unknown>()
      .scaleExtent([MIN_SCALE, MAX_SCALE])
      .filter((event: Event) => {
        // Свой жест у элемента (ручка перетаскивания блока) — полотно не едет.
        if (
          event.target instanceof Element &&
          event.target.closest('[data-no-pan]') !== null
        ) {
          return false
        }
        if (event instanceof WheelEvent) return event.ctrlKey || event.metaKey
        // Правая кнопка — контекстное меню, а Ctrl+клик на Mac — она же.
        return event instanceof MouseEvent
          ? !event.ctrlKey && event.button === 0
          : true
      })
      .constrain((transform, extent, translateExtent) =>
        keepInView(transform, extent, translateExtent, inset.current),
      )
      .on('start', (event: D3ZoomEvent<HTMLElement, unknown>) => {
        // Жест человека — движение за курсором, без перехода: с ним холст
        // отставал бы от руки. Программная установка (`set`) сюда не попадает:
        // у неё нет исходного события, и переход она выбирает сама.
        const source: unknown = event.sourceEvent
        if (!(source instanceof Event)) return
        sheet.removeAttribute(SMOOTH_ATTRIBUTE)
        if (source.type === 'mousedown') panel.setAttribute(DRAGGING_ATTRIBUTE, '')
      })
      .on('zoom', (event: D3ZoomEvent<HTMLElement, unknown>) => {
        sheet.style.transform = cssTransform(event.transform)
        if (scale.current !== event.transform.k) {
          scale.current = event.transform.k
          for (const listener of listeners.current) listener()
        }
      })
      .on('end', () => {
        panel.removeAttribute(DRAGGING_ATTRIBUTE)
      })

    const selection = select(panel)
    selection.call(zooming).on('dblclick.zoom', null)
    behavior.current = zooming

    // Холст рисуется сразу и без перехода. Трансформацию библиотека держит на
    // окне и при повторном подключении сохраняет, а вот со стиля холста её
    // снимает очистка — и первое же движение поехало бы не с места полотна, а
    // из угла, увозя за собой всё дерево. Переход тут был бы не плавностью, а
    // ложью: холст никуда не двигался, он всего лишь заново нарисован.
    sheet.removeAttribute(SMOOTH_ATTRIBUTE)
    zooming.transform(selection, zoomTransform(panel))

    // Колесо без клавиш — панорама. Библиотека считает любое колесо масштабом,
    // поэтому такие события она отфильтровывает, а двигает полотно этот
    // обработчик. `passive: false` — чтобы страница под полотном не ехала.
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return
      event.preventDefault()
      // Переход снимается здесь, а не в обработчике начала жеста: тот отличает
      // жест от программной установки по исходному событию, а у `translateBy`
      // его нет — для библиотеки это программный вызов. С оставшимся переходом
      // каждый щелчок колеса ехал бы свои 260 мс, и вместо панорамы получались
      // бы ступеньки.
      sheet.removeAttribute(SMOOTH_ATTRIBUTE)
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? LINE_PX
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? panel.clientHeight
            : 1
      const { k } = zoomTransform(panel)
      zooming.translateBy(
        selection,
        (-event.deltaX * unit) / k,
        (-event.deltaY * unit) / k,
      )
    }
    panel.addEventListener('wheel', onWheel, { passive: false })

    // Фокус пришёл на узел с клавиатуры — узел обязан быть в окне: окно
    // обрезает, а не прокручивает, и само браузер его не подвинет. Только с
    // клавиатуры (`:focus-visible`): мышью нажимают то, что и так видно, а
    // двигать карточку под нажатой кнопкой значило бы увести её из-под
    // курсора до отпускания — и нажатие не засчиталось бы.
    const onFocus = (event: FocusEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.matches(':focus-visible')) return
      const branch = target.closest(BRANCH_SELECTOR)
      if (branch === null) return
      const box = branch.getBoundingClientRect()
      const frame = panel.getBoundingClientRect()
      // Из экранных координат обратно в координаты дерева — по ТОЙ матрице,
      // которая нарисована сейчас, а не по конечной: во время перехода они
      // разные, и именно на этом узел переставал доезжать.
      const drawn = new DOMMatrixReadOnly(
        getComputedStyle(sheet).transform === 'none'
          ? undefined
          : getComputedStyle(sheet).transform,
      ).inverse()
      const from = drawn.transformPoint(
        new DOMPoint(box.left - frame.left, box.top - frame.top),
      )
      const to = drawn.transformPoint(
        new DOMPoint(box.right - frame.left, box.bottom - frame.top),
      )
      api.reveal({ left: from.x, top: from.y, right: to.x, bottom: to.y })
    }
    panel.addEventListener('focusin', onFocus)

    return () => {
      panel.removeEventListener('wheel', onWheel)
      panel.removeEventListener('focusin', onFocus)
      selection.on('.zoom', null)
      panel.removeAttribute(DRAGGING_ATTRIBUTE)
      sheet.removeAttribute(SMOOTH_ATTRIBUTE)
      sheet.style.transform = ''
      behavior.current = null
    }
  }, [enabled, viewport, canvas, api])

  return api
}

/**
 * Границы панорамы: под серединой окна всегда есть карточка.
 *
 * Середина крайней карточки может дойти до середины окна, но не дальше:
 * тянут вправо — директор встаёт в центр экрана и там останавливается;
 * тянут влево — в центр встаёт самая дальняя колонка. Так крайний узел
 * можно поставить в центр, а не только прижать к краю (просьба владельца).
 * Где у крайней карточки середина, говорит `inset` — половины крайних
 * карточек от раскладки. Уехать дальше и потерять дерево из виду — самая
 * частая беда бесконечных полотен, а искать его потом нечем: полосы
 * прокрутки у полотна нет.
 *
 * Библиотека на нашем месте либо прижимала бы дерево к краю, либо ставила по
 * центру; центрирование двигало бы дерево само по себе — в том числе тот
 * узел, который движение обязано держать на месте. Здесь дерево лишь
 * притягивается обратно к середине, когда его увели за неё.
 *
 * Возвращает ту же трансформацию, если двигать нечего.
 */
export function keepInView(
  transform: ZoomTransform,
  extent: Extent,
  world: Extent,
  inset: Inset = ZERO_INSET,
): ZoomTransform {
  const [[left, top], [right, bottom]] = extent
  const [x0, y0] = transform.apply(world[0])
  const [x1, y1] = transform.apply(world[1])
  const k = transform.k
  const dx = shiftIntoBounds(
    x0 + inset.left * k,
    x1 - inset.right * k,
    left,
    right,
  )
  const dy = shiftIntoBounds(
    y0 + inset.top * k,
    y1 - inset.bottom * k,
    top,
    bottom,
  )

  if (dx === 0 && dy === 0) return transform
  return transform.translate(dx / transform.k, dy / transform.k)
}

/** На сколько подвинуть отрезок по оси, чтобы он накрывал середину окна. */
function shiftIntoBounds(
  start: number,
  end: number,
  min: number,
  max: number,
): number {
  const center = (min + max) / 2
  if (start > center) return center - start
  if (end < center) return center - end
  return 0
}

/**
 * На сколько сдвинуть окно, чтобы прямоугольник оказался внутри него с
 * отступом. Ноль по оси, если по ней и так видно: отбирать у человека то, на
 * что он смотрит, хуже, чем не делать ничего. Прямоугольник шире окна
 * показывается с левого и верхнего края.
 */
export function shiftToReveal(rect: Rect, viewport: Size): { x: number; y: number } {
  const axis = (start: number, end: number, size: number): number => {
    const min = VIEW_MARGIN_PX
    const max = size - VIEW_MARGIN_PX
    if (start < min) return min - start
    if (end > max) return Math.max(max - end, min - start)
    return 0
  }
  return {
    x: axis(rect.left, rect.right, viewport.width),
    y: axis(rect.top, rect.bottom, viewport.height),
  }
}
