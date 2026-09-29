import { useEffect, useRef, type RefObject } from 'react'
import type { ChatMessage } from '@/entities/chat'
import { canSelect, selectWhole, type MessageSelection } from './selection'

// Протяжка у края ленты прокручивает её: чем ближе к краю, тем быстрее.
const EDGE_ZONE_PX = 48
const MAX_SCROLL_STEP_PX = 16
// Здесь протяжка своя: в плеере — перемотка, в полях — выделение их текста.
const OWN_DRAG = 'media-controller, input, textarea, [contenteditable="true"]'

/** id выбираемых сообщений между двумя строками включительно — по порядку треда. */
export function selectableBetween(
  messages: readonly ChatMessage[],
  fromSeq: number,
  toSeq: number,
): number[] {
  const low = Math.min(fromSeq, toSeq)
  const high = Math.max(fromSeq, toSeq)
  return messages
    .filter((message) => message.seq >= low && message.seq <= high && canSelect(message))
    .map((message) => message.id)
}

// Отпускание кнопки над сообщением даёт щелчок: в выборе он снял бы отметку,
// на фото — открыл бы просмотр.
function swallowNextClick(): void {
  const swallow = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', swallow, { capture: true, once: true })
  // Отпустили мимо сообщений — щелчка не будет, и чужой следующий не трогать.
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }))
}

interface Drag {
  pointerId: number
  /** Выбранное до протяжки — она добавляет к нему, а не заменяет. */
  base: MessageSelection | null
  fromSeq: number | null
  toSeq: number | null
  /** Протяжка ушла за пределы первого сообщения — это уже выбор, не выделение текста. */
  selecting: boolean
  /** Esc посреди протяжки: выбор снят, до отпускания кнопки она ничего не выбирает. */
  cancelled: boolean
  x: number
  y: number
}

/**
 * Протяжка мышью через несколько сообщений включает выбор сообщений вместо
 * выделения текста: оно захватило бы время, подписи и аватары. Внутри одного
 * сообщения текст выделяется как обычно — его можно скопировать кусочком.
 * Выбраны все сообщения от первого до того, что под курсором; за краем ленты
 * она прокручивается.
 */
export function useDragSelect({
  viewport,
  enabled,
  messages,
  selection,
  onSelect,
}: {
  viewport: RefObject<HTMLElement | null>
  /** Лента на экране — элемент `viewport` смонтирован. */
  enabled: boolean
  messages: readonly ChatMessage[]
  selection: MessageSelection | null
  /** Новый выбор: протянутые сообщения целиком плюс выбранное до протяжки. */
  onSelect: (selection: MessageSelection | null) => void
}): void {
  const latest = useRef({ messages, selection, onSelect })
  useEffect(() => {
    latest.current = { messages, selection, onSelect }
  })

  useEffect(() => {
    const frame = viewport.current
    if (!enabled || !frame) return
    let drag: Drag | null = null
    let scrollFrame = 0

    // Курсор над шапкой или над полем ввода — берётся крайняя видимая строка.
    // Справа — край содержимого, а не рамки: на полосе прокрутки строк нет.
    const rowSeqAt = (x: number, y: number): number | null => {
      const box = frame.getBoundingClientRect()
      const contentRight = box.left + frame.clientLeft + frame.clientWidth
      const pointX = Math.min(Math.max(x, box.left + 1), contentRight - 1)
      const pointY = Math.min(Math.max(y, box.top + 1), box.bottom - 1)
      const row = document.elementFromPoint(pointX, pointY)?.closest<HTMLElement>('[data-seq]')
      return row && frame.contains(row) ? Number(row.dataset.seq) : null
    }

    const update = () => {
      if (!drag || drag.cancelled) return
      const seq = rowSeqAt(drag.x, drag.y)
      if (seq === null) return
      if (drag.fromSeq === null) {
        // Нажали мимо сообщений (на плашку дня) — начало там, куда пришли.
        drag.fromSeq = seq
        drag.toSeq = seq
        return
      }
      if (!drag.selecting) {
        if (seq === drag.fromSeq) return
        drag.selecting = true
        frame.style.userSelect = 'none'
      }
      // Браузер ещё ведёт своё выделение от нажатия — гасить на каждом шаге.
      window.getSelection()?.removeAllRanges()
      if (seq === drag.toSeq) return
      drag.toSeq = seq
      const { messages: current, onSelect: select } = latest.current
      select(selectWhole(drag.base, selectableBetween(current, drag.fromSeq, seq)))
    }

    const edgeStep = (): number => {
      if (!drag?.selecting || drag.cancelled) return 0
      const box = frame.getBoundingClientRect()
      const speed = (distance: number) =>
        Math.ceil(MAX_SCROLL_STEP_PX * Math.min(1, (EDGE_ZONE_PX - distance) / EDGE_ZONE_PX))
      if (drag.y - box.top < EDGE_ZONE_PX) return -speed(drag.y - box.top)
      if (box.bottom - drag.y < EDGE_ZONE_PX) return speed(box.bottom - drag.y)
      return 0
    }

    const autoScroll = () => {
      scrollFrame = 0
      const step = edgeStep()
      if (step === 0) return
      frame.scrollTop += step
      update()
      scrollFrame = requestAnimationFrame(autoScroll)
    }

    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      drag.x = event.clientX
      drag.y = event.clientY
      update()
      if (scrollFrame === 0 && edgeStep() !== 0) scrollFrame = requestAnimationFrame(autoScroll)
    }

    // Лента уехала под неподвижным курсором (колесо, клавиши) — под ним другие строки.
    const onScroll = () => update()

    // Выбор снимает Esc в треде; протяжка с зажатой кнопкой не должна вернуть его
    // на следующем же движении.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drag) drag.cancelled = true
    }

    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('keydown', onKey)
      frame.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(scrollFrame)
      scrollFrame = 0
      frame.style.userSelect = ''
      drag = null
    }

    function onEnd(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.pointerId) return
      if (drag.selecting && event.type === 'pointerup') swallowNextClick()
      stop()
    }

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      // Сама лента, а не строка в ней, под курсором только на полосе прокрутки.
      if (event.target === frame) return
      if (event.target instanceof Element && event.target.closest(OWN_DRAG)) return
      stop()
      const { selection: selected } = latest.current
      const fromSeq = rowSeqAt(event.clientX, event.clientY)
      drag = {
        pointerId: event.pointerId,
        base: selected,
        fromSeq,
        toSeq: fromSeq,
        selecting: false,
        cancelled: false,
        x: event.clientX,
        y: event.clientY,
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onEnd)
      window.addEventListener('pointercancel', onEnd)
      window.addEventListener('keydown', onKey)
      frame.addEventListener('scroll', onScroll, { passive: true })
    }

    frame.addEventListener('pointerdown', onDown)
    return () => {
      frame.removeEventListener('pointerdown', onDown)
      stop()
    }
  }, [viewport, enabled])
}
