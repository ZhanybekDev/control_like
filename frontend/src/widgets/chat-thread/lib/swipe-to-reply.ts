import { useRef, useState } from 'react'
import { LEFT, useSwipeable, type SwipeEventData, type SwipeableHandlers } from 'react-swipeable'

// Дальше пузырь не тянется — как в Telegram, он лишь приоткрывает иконку.
export const MAX_SHIFT_PX = 72
// С этого сдвига отпускание берёт сообщение в ответ; иконка к нему проявляется.
export const REPLY_AT_PX = 56
// Меньший сдвиг — ещё не свайп: палец дрогнул при касании или прокрутке.
const START_AFTER_PX = 12

export interface SwipeToReply {
  handlers: SwipeableHandlers
  /** На сколько пузырь сейчас сдвинут влево, px. 0 — не тянут. */
  shift: number
}

function selectionInside(event: SwipeEventData['event']): boolean {
  const row = event.currentTarget
  const selection = window.getSelection()
  return (
    row instanceof Node &&
    selection !== null &&
    !selection.isCollapsed &&
    row.contains(selection.anchorNode)
  )
}

/**
 * Свайп сообщения справа налево — ответ на него, как в Telegram.
 *
 * Направление решает первое движение: начали вертикально — это прокрутка
 * ленты, и дальнейший уход вбок её не перехватывает. Только касание: мышью
 * не свайпают, у неё меню и протяжка-выбор. Пока в сообщении выделен текст,
 * движение пальца двигает маркеры выделения, а не пузырь.
 */
export function useSwipeToReply(onReply: () => void, enabled: boolean): SwipeToReply {
  const [shift, setShift] = useState(0)
  const tracking = useRef(false)

  const handlers = useSwipeable({
    delta: START_AFTER_PX,
    onSwiping: ({ first, dir, deltaX, event }) => {
      if (first) tracking.current = enabled && dir === LEFT && !selectionInside(event)
      if (!tracking.current) return
      setShift(Math.min(Math.max(-deltaX, 0), MAX_SHIFT_PX))
    },
    onSwiped: ({ deltaX }) => {
      const reply = tracking.current && -deltaX >= REPLY_AT_PX
      tracking.current = false
      setShift(0)
      if (reply) onReply()
    },
  })

  return { handlers, shift }
}
