import { dayKey, type ChatMessage } from '@/entities/chat'

// Сообщения одного автора подряд в пределах пяти минут — одна серия: подпись
// у первого, аватар у последнего, пузыри склеены у стенки.
const SERIES_GAP_MS = 5 * 60 * 1000
// Серия — одна строка виртуализатора и рисуется целиком. Потолок не даёт
// потоку сообщений без пауз затащить в DOM всю историю разом.
export const SERIES_MAX_MESSAGES = 30

/** Строка ленты: системное сообщение или серия сообщений одного автора. */
export interface TranscriptItem {
  /** id первого сообщения. */
  key: number
  /** У системной строки и сообщения бывшего сотрудника — ровно одно. */
  messages: ChatMessage[]
  /** Перед строкой — плашка дня. */
  newDay: boolean
  /** Перед строкой — полоса «Новые». */
  unreadStart: boolean
}

interface Stamp {
  time: number
  day: string
}

// Сообщение в кэше истории не меняется на месте — правка приходит новым
// объектом. Поэтому время и день Бишкека считаются один раз на объект, а не
// заново для всей ленты на каждое новое сообщение.
const stamps = new WeakMap<ChatMessage, Stamp>()

function stampOf(message: ChatMessage): Stamp {
  let stamp = stamps.get(message)
  if (stamp === undefined) {
    const at = new Date(message.createdAt)
    stamp = { time: at.getTime(), day: dayKey(at) }
    stamps.set(message, stamp)
  }
  return stamp
}

function continues(message: ChatMessage, previous: ChatMessage): boolean {
  if (previous.kind === 'system' || message.kind === 'system') return false
  if (!message.author || previous.author?.userId !== message.author.userId) return false
  // Сторона пузыря — по кабинету на момент отправки: пересаженный сотрудник
  // до и после пересадки — разные серии, даже если между ними минута.
  if (previous.authorCabinetId !== message.authorCabinetId) return false
  const gap = stampOf(message).time - stampOf(previous).time
  return gap < SERIES_GAP_MS && stampOf(message).day === stampOf(previous).day
}

/** Та же строка: для `memo` строки ленты, которой каждый пересчёт даёт новый объект. */
export function sameItem(a: TranscriptItem, b: TranscriptItem): boolean {
  return (
    a === b ||
    (a.key === b.key &&
      a.newDay === b.newDay &&
      a.unreadStart === b.unreadStart &&
      a.messages.length === b.messages.length &&
      a.messages.every((message, index) => message === b.messages[index]))
  )
}

/**
 * Режет ленту на строки. Полосы дня и «Новые» всегда открывают строку, так что
 * серия целиком лежит под ними.
 */
export function groupTranscript(
  messages: readonly ChatMessage[],
  firstUnreadSeq: number | null,
  myCabinetId: number,
): TranscriptItem[] {
  const items: TranscriptItem[] = []
  let previous: ChatMessage | undefined
  for (const message of messages) {
    const unreadStart =
      firstUnreadSeq !== null &&
      message.seq === firstUnreadSeq &&
      message.authorCabinetId !== myCabinetId
    const current = items.at(-1)
    if (
      current &&
      previous &&
      !unreadStart &&
      current.messages.length < SERIES_MAX_MESSAGES &&
      continues(message, previous)
    ) {
      current.messages.push(message)
    } else {
      items.push({
        key: message.id,
        messages: [message],
        newDay: previous === undefined || stampOf(message).day !== stampOf(previous).day,
        unreadStart,
      })
    }
    previous = message
  }
  return items
}
