import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { ZoomTransform } from 'd3-zoom'
import type { TreeShape } from './build-tree'
import { layoutTree, SPACING, type Box, type Size } from './layout'
import { VIEW_MARGIN_PX, type TreeZoom } from './use-tree-zoom'

/**
 * Сколько после раскрытия узел ещё держится на месте при перестроениях без
 * него самого. Метрики детей приезжают в первые сотни миллисекунд и меняют
 * высоты; полутора секунд с запасом хватает, а дальше человек мог уйти
 * смотреть другое, и двигать ему экран было бы уже самоуправством.
 */
const HOLD_WINDOW_MS = 1500

/** Атрибут на первый кадр после появления: на своё место — без перехода. */
const FRESH_ATTRIBUTE = 'data-fresh'
/** Ветка (`li`) вокруг элемента узла и уровень (`ul`) его детей — по ролям. */
const BRANCH_SELECTOR = '[role="treeitem"]'
const LEVEL_SELECTOR = ':scope > [role="group"]'

export interface TreeLayoutOptions {
  root: RefObject<HTMLElement | null>
  /** Живые элементы узлов — по ним меряются карточки. */
  elements: RefObject<Map<number, HTMLElement>>
  roots: readonly number[]
  /** Видимые узлы: меняются они — меняется и раскладка. */
  visibleIds: readonly number[]
  shape: TreeShape<unknown>
  /** Кого человек раскрыл или свернул последним. */
  lastToggled: RefObject<number | null>
  zoom: TreeZoom
  /** Ложь — дерево показано списком, и раскладывать нечего. */
  enabled: boolean
}

/**
 * Раскладка дерева на полотне и её движение.
 *
 * Меряет карточки, считает их места (`layout.ts`) и записывает каждой ветке
 * координаты CSS-переменными — относительно ветки родителя, чтобы вложенный
 * DOM с ролями дерева остался как есть. Переезд на новое место — CSS-переход
 * на `translate`; линии связей получают свои длины теми же переменными и
 * едут в том же ритме. Считается это в `useLayoutEffect`, то есть после
 * перестроения DOM, но до кадра: промежуточного состояния человек не видит.
 *
 * Главное правило движения: раскрыл узел — его дети встают в середину окна
 * (`centerBranch`). Человек раскрывает ветку, чтобы смотреть на детей, а не
 * на родителя: дети появляются справа и расходятся от узла вверх и вниз, и у
 * края окна они оказывались за ним — нажатие выглядело так, будто ничего не
 * произошло (замечание владельца).
 *
 * Второе правило: узел, который человек свернул, с места экрана не сходит.
 * Родитель стоит по центру детей, поэтому сворачивание двигает в раскладке
 * и его самого, и всё вокруг; человек же нажал на карточку и смотрит на неё.
 * Полотно сдвигается ровно на сдвиг этой карточки — тем же переходом, что и
 * карточки, и в сумме она стоит в каждом кадре. То же удержание работает и
 * при раскрытии на первом кадре, когда детей ещё нет, а в карточке уже
 * появился скелетон, и в первые секунды после: метрики детей приезжают и
 * меняют высоты, но заново в середину ничего не ставится — человек мог уже
 * потянуть полотно, и дёргать его обратно было бы самоуправством. Столбец
 * растёт от родителя в обе стороны, так что удержание родителя держит и
 * середину детей. Держится только узел, нажатый человеком: подгрузка корней
 * и раскрытие по умолчанию никого не держат — там дерево ещё только
 * появляется.
 *
 * Перестроения приходят чаще, чем длится переезд: раскрыл ветку — поехали
 * карточки, через сотню миллисекунд приехали метрики детей — и высоты
 * поменялись. Высоты сторожит `ResizeObserver`, а прерванный переход CSS
 * продолжает с той точки, где его застали, — скачка не бывает.
 */
export function useTreeLayout({
  root,
  elements,
  roots,
  visibleIds,
  shape,
  lastToggled,
  zoom,
  enabled,
}: TreeLayoutOptions): void {
  const previous = useRef(new Map<number, Box>())
  /** Родители узлов на прошлой раскладке: свёрнутого узла в дереве уже нет. */
  const previousParents = useRef(new Map<number, number | null>())
  /** Узел, который держится на месте экрана, пока его ветка перестраивается. */
  const anchor = useRef<number | null>(null)
  /** До какого момента якорь держится и при перестроениях без него. */
  const holdUntil = useRef(0)
  const observer = useRef<ResizeObserver | null>(null)
  /** Что сторожит наблюдатель — и чей это узел. */
  const observed = useRef(new Map<Element, number>())
  /** Последняя раскладка — для наблюдателя, у которого своей нет. */
  const relayout = useRef<() => void>(() => {})
  /**
   * Дерево, которому принадлежат запомненные места.
   *
   * Ссылки переживают размонтирование, а холст — нет: страница показывает
   * заглушку, пока дерево не пришло, и возвращается уже с новым холстом в
   * начале координат. Раскладка же считала бы это продолжением прежней и
   * оставила бы холст там, где он оказался, вместо первого показа.
   */
  const drawnIn = useRef<HTMLElement | null>(null)

  useEffect(() => {
    return () => {
      observer.current?.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    const container = root.current
    if (container === null) return

    if (!enabled) {
      // Список на телефоне живёт на странице: расставлять нечего, а прежние
      // места лучше забыть — вернувшись на полотно, дерево покажется заново.
      observer.current?.disconnect()
      observed.current.clear()
      previous.current = new Map()
      previousParents.current = new Map()
      anchor.current = null
      container.style.removeProperty('--org-gap')
      container.style.removeProperty('--org-elbow')
      return
    }

    const run = (): void => {
      if (drawnIn.current !== container) {
        drawnIn.current = container
        previous.current = new Map()
        previousParents.current = new Map()
        anchor.current = null
        holdUntil.current = 0
      }

      const visible = new Set(visibleIds)
      const sizes = new Map<number, Size>()
      const branches = new Map<number, HTMLElement>()
      for (const id of visibleIds) {
        const element = elements.current.get(id)
        const branch = element?.closest<HTMLElement>(BRANCH_SELECTOR)
        if (element === undefined || branch === null || branch === undefined) {
          throw new Error(`Оргструктура: узел ${id} виден, но не отрисован`)
        }
        // Размеры по раскладке, без трансформаций: масштаб полотна и
        // недоигранный переезд к месту карточки отношения не имеют.
        sizes.set(id, { width: element.offsetWidth, height: element.offsetHeight })
        branches.set(id, branch)
      }
      const childrenOf = (id: number): readonly number[] =>
        (shape.childrenOf.get(id) ?? []).filter((child) => visible.has(child))
      const layout = layoutTree(roots, childrenOf, sizes)

      const before = previous.current
      const next = layout.boxes
      const parentsBefore = previousParents.current
      const parents = new Map(
        visibleIds.map((id) => [id, shape.parentOf.get(id) ?? null] as const),
      )
      previous.current = new Map(next)
      previousParents.current = parents

      // Сначала полотно, потом карточки. Библиотека полотна читает размер
      // окна, а чтение размера применяет уже записанные стили — и переходы
      // карточек стартовали бы на несколько миллисекунд раньше перехода
      // полотна. Пока стили не записаны, читать можно сколько угодно.
      zoom.setWorld(
        { width: layout.width, height: layout.height },
        layout.inset,
      )
      if (before.size === 0) {
        zoom.set(firstView(layout.height, zoom.viewport().height), false)
      } else {
        const appeared = visibleIds.filter((id) => !before.has(id))
        const vanished = [...before.keys()].filter((id) => !next.has(id))
        const toggled = lastToggled.current
        const now = performance.now()
        // Пришли дети нажатого узла — это раскрытие; ушли — сворачивание.
        // Подгрузка корней по умолчанию тоже меняет состав, но не его.
        const opened =
          toggled !== null &&
          appeared.some((id) => parents.get(id) === toggled)
        const closed =
          toggled !== null &&
          vanished.some((id) => parentsBefore.get(id) === toggled)
        if (appeared.length > 0 || vanished.length > 0) {
          // Якорь — нажатый узел, но только если это его дети пришли или
          // ушли: при чужом перестроении держать некого.
          const own = opened || closed
          anchor.current = own ? toggled : null
          holdUntil.current = own ? now + HOLD_WINDOW_MS : 0
        } else if (
          toggled !== null &&
          before.get(toggled)?.height !== next.get(toggled)?.height
        ) {
          // Поменялась высота самой нажатой карточки: в ней появился или
          // пропал скелетон загрузки. Это первый кадр раскрытия, а не чужое
          // перестроение.
          anchor.current = toggled
        } else if (now > holdUntil.current) {
          anchor.current = null
        }

        let view = zoom.current()
        const held = anchor.current
        const from = held === null ? undefined : before.get(held)
        const to = held === null ? undefined : next.get(held)
        if (held !== null && from !== undefined && to !== undefined) {
          // На месте держится середина карточки, а не верх: пока грузятся
          // дети, карточка на миг вырастает скелетоном, и верх с серединой
          // расходятся. Середина же стоит — карточка раздаётся в обе стороны.
          view = view.translate(
            -(centerOf(to).x - centerOf(from).x),
            -(centerOf(to).y - centerOf(from).y),
          )
          if (opened) {
            const children = childrenOf(held)
              .map((id) => next.get(id))
              .filter((box): box is Box => box !== undefined)
            view = centerBranch(view, children, zoom.viewport())
          }
        }
        zoom.set(view, true)
      }

      const fresh: Element[] = []
      for (const id of visibleIds) {
        const box = next.get(id)
        const branch = branches.get(id)
        if (box === undefined || branch === undefined) continue
        // Ветка ребёнка лежит в уровне, а уровень стоит у правого края
        // карточки родителя на её середине — там, где начинается линия.
        // Корень показа лежит в корне дерева, даже если родитель у него есть,
        // но не показан.
        const parent = parents.get(id) ?? null
        const parentBox = parent === null ? undefined : next.get(parent)
        const originX = parentBox === undefined ? 0 : parentBox.x + parentBox.width
        const originY =
          parentBox === undefined ? 0 : parentBox.y + parentBox.height / 2
        settle(
          branch,
          { '--org-x': box.x - originX, '--org-y': box.y - originY },
          fresh,
        )

        const kids = childrenOf(id)
        const first = kids.length > 0 ? next.get(kids[0]) : undefined
        const last = kids.length > 0 ? next.get(kids[kids.length - 1]) : undefined
        if (first === undefined || last === undefined) continue
        const level = branch.querySelector<HTMLElement>(LEVEL_SELECTOR)
        if (level === null) {
          throw new Error(`Оргструктура: у узла ${id} есть дети, но нет уровня`)
        }
        // Вертикаль уровня идёт от середины первого ребёнка до середины
        // последнего, а родитель стоит ровно между ними — значит, от его
        // середины она расходится на равный размах вверх и вниз.
        settle(
          level,
          {
            '--org-fan': (centerOf(last).y - centerOf(first).y) / 2,
            '--org-reach': first.x - (box.x + box.width) - SPACING.column / 2,
          },
          fresh,
        )
      }
      container.style.setProperty('--org-gap', `${SPACING.column}px`)
      container.style.setProperty('--org-elbow', `${SPACING.elbow}px`)

      // Новым элементам место записано вместе с запретом перехода, но переход
      // сработал бы всё равно: браузер сравнивает с тем стилем, что застал
      // при замере, — а там места ещё не было. Поэтому стили применяются
      // сейчас же, и только потом запрет снимается: место уже совпадает, и
      // ехать некуда.
      if (fresh.length > 0) {
        flushStyles(container)
        for (const element of fresh) element.removeAttribute(FRESH_ATTRIBUTE)
      }
    }

    relayout.current = run
    run()

    // Высоты меняются и без перестроения дерева: приехали метрики, пропал
    // скелетон. Полотну об этом никто не скажет, кроме наблюдателя.
    observer.current ??= new ResizeObserver((entries) => {
      const grown = entries.some((entry) => {
        const id = observed.current.get(entry.target)
        const known = id === undefined ? undefined : previous.current.get(id)
        return (
          known === undefined ||
          !(entry.target instanceof HTMLElement) ||
          known.width !== entry.target.offsetWidth ||
          known.height !== entry.target.offsetHeight
        )
      })
      if (grown) relayout.current()
    })
    const watcher = observer.current
    const live = new Set<Element>()
    for (const id of visibleIds) {
      const element = elements.current.get(id)
      if (element === undefined) continue
      live.add(element)
      if (!observed.current.has(element)) {
        watcher.observe(element)
        observed.current.set(element, id)
      }
    }
    for (const element of observed.current.keys()) {
      if (live.has(element)) continue
      watcher.unobserve(element)
      observed.current.delete(element)
    }
  }, [enabled, root, elements, roots, visibleIds, shape, lastToggled, zoom])
}

function centerOf(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * Первый показ: масштаб 1:1, слева с отступом. Дерево короче окна стоит по
 * центру, а не у верхнего края: у верхнего узла тогда есть куда раскрыться
 * вверх. Дерево выше окна показывается с начала — середина у него ничем не
 * примечательна.
 */
function firstView(treeHeight: number, viewportHeight: number): ZoomTransform {
  const y = Math.max(VIEW_MARGIN_PX, (viewportHeight - treeHeight) / 2)
  return new ZoomTransform(1, VIEW_MARGIN_PX, y)
}

/**
 * Раскрытые дети — в середину окна.
 *
 * Середина столбца детей — от верха первого до низа последнего — встаёт в
 * середину окна по обеим осям. Столбец выше окна тоже: так видно больше
 * всего детей, поровну сверху и снизу. Полотно едет всегда, даже если дети
 * и так были видны: человек раскрыл ветку, чтобы смотреть на неё, и ждёт,
 * что она окажется перед глазами, а не где-то на экране.
 *
 * Родителя это может увести за левый край — на полотне уже, чем родитель с
 * коридором и половиной ребёнка, то есть на ноутбуке. Нарочно: середина
 * окна отдана детям, как и просили, а родитель угадывается по линиям, что
 * ведут к нему, и возвращается одним движением. Держать его в окне значило
 * бы ставить детей правее середины и резать их краем — ровно то, на что
 * жаловались.
 *
 * Границы панорамы (`keepInView`) применит `set`: здесь они не нужны.
 */
export function centerBranch(
  view: ZoomTransform,
  children: readonly Box[],
  viewport: Size,
): ZoomTransform {
  if (children.length === 0) return view
  const column = {
    left: Math.min(...children.map((box) => box.x)),
    top: Math.min(...children.map((box) => box.y)),
    right: Math.max(...children.map((box) => box.x + box.width)),
    bottom: Math.max(...children.map((box) => box.y + box.height)),
  }
  const shift = {
    x: viewport.width / 2 - view.applyX((column.left + column.right) / 2),
    y: viewport.height / 2 - view.applyY((column.top + column.bottom) / 2),
  }
  if (shift.x === 0 && shift.y === 0) return view
  return view.translate(shift.x / view.k, shift.y / view.k)
}

/**
 * Пишет элементу переменные его места. Элементу, у которого места ещё не
 * было, — с запретом перехода на первый кадр (`FRESH_ATTRIBUTE`): иначе он
 * приехал бы на своё место из угла.
 */
function settle(
  element: HTMLElement,
  vars: Readonly<Record<`--org-${string}`, number>>,
  fresh: Element[],
): void {
  const entries = Object.entries(vars)
  if (entries.some(([name]) => element.style.getPropertyValue(name) === '')) {
    element.setAttribute(FRESH_ATTRIBUTE, '')
    fresh.push(element)
  }
  for (const [name, value] of entries) {
    element.style.setProperty(name, `${value}px`)
  }
}

/** Применяет записанные стили сейчас: чтение размера сбрасывает очередь. */
function flushStyles(element: HTMLElement): void {
  element.getBoundingClientRect()
}
