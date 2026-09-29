import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ChatMessage } from '@/entities/chat'
import { chatMessage } from '@/entities/chat/lib/test-fixtures'
import { selectableBetween, useDragSelect } from './drag-select'
import { canSelect, type MessageSelection } from './selection'

const ROW_HEIGHT = 100
const FIRST_ROW_TOP = 100
// Последняя строка упирается в нижний край ленты.
const FRAME = { top: 0, bottom: 600, left: 0, right: 400 }

const message = (seq: number, over: Partial<ChatMessage> = {}) =>
  chatMessage({ id: seq * 100, seq, ...over })

// Строки по 100 px: seq 1 — с 100 до 200, seq 2 — с 200 до 300 и так далее.
const MESSAGES = [
  message(1),
  message(2, { kind: 'system', author: null }),
  message(3),
  message(4, { deletedAt: '2026-09-29T06:05:00.000Z' }),
  message(5),
]
const rowY = (seq: number) => FIRST_ROW_TOP + (seq - 1) * ROW_HEIGHT + ROW_HEIGHT / 2

function Harness({
  selection,
  onSelect,
}: {
  selection: MessageSelection | null
  onSelect: (selection: MessageSelection | null) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  useDragSelect({ viewport, enabled: true, messages: MESSAGES, selection, onSelect })
  return (
    <div ref={viewport} data-testid="frame">
      {MESSAGES.map((item) => (
        <div key={item.id} data-seq={item.seq}>
          <p>{item.body}</p>
        </div>
      ))}
      <input data-testid="field" />
    </div>
  )
}

function setup(selection: MessageSelection | null = null) {
  const onSelect = vi.fn<(selection: MessageSelection | null) => void>()
  const view = render(<Harness selection={selection} onSelect={onSelect} />)
  const frame = view.getByTestId('frame')
  vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
    ...FRAME,
    x: FRAME.left,
    y: FRAME.top,
    width: FRAME.right - FRAME.left,
    height: FRAME.bottom - FRAME.top,
    toJSON: () => FRAME,
  })
  document.elementFromPoint = (_x: number, y: number) => {
    const index = Math.floor((y - FIRST_ROW_TOP) / ROW_HEIGHT)
    const row = frame.querySelectorAll('[data-seq]')[index]
    return row?.querySelector('p') ?? frame
  }
  return { onSelect, frame, view }
}

function pointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  target: EventTarget,
  y: number,
  pointerType = 'mouse',
) {
  const event = new MouseEvent(type, { bubbles: true, clientX: 200, clientY: y, button: 0 })
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    pointerId: { value: 1 },
  })
  target.dispatchEvent(event)
}

/** Выбранные целиком сообщения — в том виде, как их отдала протяжка. */
const whole = (...ids: number[]): MessageSelection => new Map(ids.map((id) => [id, null]))

const textOf = (frame: HTMLElement, seq: number) =>
  frame.querySelector(`[data-seq="${seq}"] p`) as HTMLElement

describe('canSelect / selectableBetween', () => {
  it('should_skip_system_and_deleted_messages', () => {
    expect(MESSAGES.map(canSelect)).toEqual([true, false, true, false, true])
    expect(selectableBetween(MESSAGES, 1, 5)).toEqual([100, 300, 500])
  })

  it('should_take_range_in_thread_order_whichever_way_it_was_dragged', () => {
    expect(selectableBetween(MESSAGES, 5, 3)).toEqual([300, 500])
    expect(selectableBetween(MESSAGES, 3, 3)).toEqual([300])
  })
})

describe('useDragSelect', () => {
  beforeEach(() => {
    window.getSelection()?.removeAllRanges()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('should_leave_text_selection_alone_inside_one_message', () => {
    const { onSelect, frame } = setup()
    pointer('pointerdown', textOf(frame, 1), rowY(1) - 20)
    pointer('pointermove', window, rowY(1) + 20)
    pointer('pointerup', window, rowY(1) + 20)
    expect(onSelect).not.toHaveBeenCalled()
    expect(frame.style.userSelect).toBe('')
  })

  it('should_select_whole_messages_once_drag_crosses_into_another', () => {
    const { onSelect, frame } = setup()
    pointer('pointerdown', textOf(frame, 1), rowY(1))
    pointer('pointermove', window, rowY(3))
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300))
    expect(frame.style.userSelect).toBe('none')

    pointer('pointermove', window, rowY(5))
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300, 500))
    // Потянули назад — выбор сжимается следом.
    pointer('pointermove', window, rowY(3))
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300))

    pointer('pointerup', window, rowY(3))
    expect(frame.style.userSelect).toBe('')
  })

  it('should_swallow_the_click_that_ends_a_drag_selection_only', () => {
    const { frame } = setup()
    const clicked = vi.fn()
    frame.addEventListener('click', clicked)

    pointer('pointerdown', textOf(frame, 1), rowY(1))
    pointer('pointermove', window, rowY(3))
    pointer('pointerup', window, rowY(3))
    textOf(frame, 3).click()
    expect(clicked).not.toHaveBeenCalled()

    textOf(frame, 3).click()
    expect(clicked).toHaveBeenCalledTimes(1)
  })

  it('should_add_to_messages_selected_before_the_drag', () => {
    // Из альбома 500 выбрано одно фото — протяжка мимо него его не трогает.
    const before: MessageSelection = new Map([[500, new Set(['a2'])]])
    const { onSelect, frame } = setup(before)
    pointer('pointerdown', textOf(frame, 1), rowY(1))
    pointer('pointermove', window, rowY(3))
    expect(onSelect).toHaveBeenLastCalledWith(
      new Map<number, ReadonlySet<string> | null>([
        [500, new Set(['a2'])],
        [100, null],
        [300, null],
      ]),
    )
  })

  it('should_take_edge_row_when_pointer_leaves_the_transcript', () => {
    const { onSelect, frame } = setup()
    pointer('pointerdown', textOf(frame, 1), rowY(1))
    // Курсор ушёл ниже ленты, на поле ввода, — берётся строка у её края.
    pointer('pointermove', window, FRAME.bottom + 300)
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300, 500))
  })

  it('should_not_bring_the_selection_back_after_esc_mid_drag', () => {
    const { onSelect, frame } = setup()
    pointer('pointerdown', textOf(frame, 1), rowY(1))
    pointer('pointermove', window, rowY(3))
    expect(onSelect).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    pointer('pointermove', window, rowY(5))
    expect(onSelect).toHaveBeenCalledTimes(1)

    // Кнопку отпустили над сообщением — щелчок всё равно не открывает его.
    const clicked = vi.fn()
    frame.addEventListener('click', clicked)
    pointer('pointerup', window, rowY(5))
    textOf(frame, 5).click()
    expect(clicked).not.toHaveBeenCalled()
  })

  it('should_follow_rows_scrolled_under_a_resting_pointer', () => {
    const { onSelect, frame } = setup()
    pointer('pointerdown', textOf(frame, 1), rowY(1))
    pointer('pointermove', window, rowY(3))
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300))

    // Колесо прокрутило ленту: под тем же курсором теперь пятая строка.
    document.elementFromPoint = () => textOf(frame, 5)
    frame.dispatchEvent(new Event('scroll'))
    expect(onSelect).toHaveBeenLastCalledWith(whole(100, 300, 500))
  })

  it('should_scroll_the_transcript_while_pointer_rests_at_its_edge', () => {
    const { frame } = setup()
    let scrollTop = 0
    Object.defineProperty(frame, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value
      },
    })
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const cancel = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancel)

    pointer('pointerdown', textOf(frame, 1), rowY(1))
    // Пока протяжка не стала выбором, край ленты не прокручивает — это выделение текста.
    pointer('pointermove', window, FRAME.top + 10)
    expect(frames).toHaveLength(0)

    pointer('pointermove', window, rowY(3))
    pointer('pointermove', window, FRAME.bottom - 10)
    expect(frames).toHaveLength(1)
    frames[0](0)
    frames[1](0)
    expect(scrollTop).toBeGreaterThan(0)
    const scrolled = scrollTop
    expect(frames).toHaveLength(3)

    // Ушли от края — прокрутка встала.
    pointer('pointermove', window, rowY(3))
    frames[2](0)
    expect(scrollTop).toBe(scrolled)
    expect(frames).toHaveLength(3)

    pointer('pointerup', window, rowY(3))
    expect(cancel).toHaveBeenCalled()
  })

  it('should_ignore_touch_player_fields_and_scrollbar', () => {
    const { onSelect, frame, view } = setup()
    const player = document.createElement('media-controller')
    textOf(frame, 1).append(player)
    for (const start of [
      () => pointer('pointerdown', textOf(frame, 1), rowY(1), 'touch'),
      () => pointer('pointerdown', player, rowY(1)),
      () => pointer('pointerdown', view.getByTestId('field'), rowY(1)),
      () => pointer('pointerdown', frame, rowY(1)),
    ]) {
      start()
      pointer('pointermove', window, rowY(5))
      pointer('pointerup', window, rowY(5))
    }
    expect(onSelect).not.toHaveBeenCalled()
  })
})
