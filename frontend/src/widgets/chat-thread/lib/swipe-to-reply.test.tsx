import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MAX_SHIFT_PX, REPLY_AT_PX, useSwipeToReply } from './swipe-to-reply'

const START = { x: 300, y: 200 }

function Row({ onReply, enabled = true }: { onReply: () => void; enabled?: boolean }) {
  const { handlers, shift } = useSwipeToReply(onReply, enabled)
  return (
    <div {...handlers} data-testid="row" data-shift={shift}>
      <p>Текст сообщения</p>
    </div>
  )
}

function touch(row: HTMLElement, path: Array<{ x: number; y: number }>, release = true) {
  fireEvent.touchStart(row, { touches: [{ clientX: START.x, clientY: START.y }] })
  for (const point of path) {
    fireEvent.touchMove(row, { touches: [{ clientX: point.x, clientY: point.y }] })
  }
  if (release) fireEvent.touchEnd(row, { touches: [] })
}

const left = (px: number) => ({ x: START.x - px, y: START.y })

describe('useSwipeToReply', () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges()
  })

  it('should_reply_when_swiped_left_past_the_threshold', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} />)
    touch(screen.getByTestId('row'), [left(20), left(REPLY_AT_PX + 4)])
    expect(onReply).toHaveBeenCalledOnce()
  })

  it('should_not_reply_and_spring_back_when_released_before_the_threshold', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} />)
    const row = screen.getByTestId('row')
    touch(row, [left(20), left(REPLY_AT_PX - 10)])
    expect(onReply).not.toHaveBeenCalled()
    expect(row).toHaveAttribute('data-shift', '0')
  })

  it('should_follow_the_finger_but_stop_at_the_max_shift', () => {
    render(<Row onReply={vi.fn()} />)
    const row = screen.getByTestId('row')
    touch(row, [left(20), left(40)], false)
    expect(row).toHaveAttribute('data-shift', '40')
    touch(row, [left(20), left(MAX_SHIFT_PX + 100)], false)
    expect(row).toHaveAttribute('data-shift', String(MAX_SHIFT_PX))
  })

  it('should_leave_a_vertical_scroll_alone_even_if_it_drifts_sideways', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} />)
    const row = screen.getByTestId('row')
    touch(row, [
      { x: START.x, y: START.y - 30 },
      { x: START.x - REPLY_AT_PX - 20, y: START.y - 40 },
    ])
    expect(onReply).not.toHaveBeenCalled()
  })

  it('should_ignore_a_right_swipe', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} />)
    touch(screen.getByTestId('row'), [{ x: START.x + 20, y: START.y }, { x: START.x + 90, y: START.y }])
    expect(onReply).not.toHaveBeenCalled()
  })

  it('should_do_nothing_when_disabled', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} enabled={false} />)
    const row = screen.getByTestId('row')
    touch(row, [left(20), left(REPLY_AT_PX + 10)])
    expect(onReply).not.toHaveBeenCalled()
    expect(row).toHaveAttribute('data-shift', '0')
  })

  it('should_leave_the_finger_to_selection_handles_while_text_is_selected', () => {
    const onReply = vi.fn()
    render(<Row onReply={onReply} />)
    const range = document.createRange()
    range.selectNodeContents(screen.getByText('Текст сообщения'))
    window.getSelection()?.addRange(range)
    touch(screen.getByTestId('row'), [left(20), left(REPLY_AT_PX + 10)])
    expect(onReply).not.toHaveBeenCalled()
  })
})
