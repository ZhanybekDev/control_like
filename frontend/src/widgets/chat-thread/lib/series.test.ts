import { describe, expect, it } from 'vitest'
import type { ChatMessage, PersonRef } from '@/entities/chat'
import { chatMessage } from '@/entities/chat/lib/test-fixtures'
import { groupTranscript, sameItem, SERIES_MAX_MESSAGES } from './series'

const MY_CABINET = 1
const PEER_CABINET = 12
const ASANOV: PersonRef = { userId: 5, name: 'Асанов Бакыт', accountId: 5, hasAvatar: true }
const NURLANOV: PersonRef = { userId: 24, name: 'Нурланов Айбек', accountId: 24, hasAvatar: false }

const message = (id: number, over: Partial<ChatMessage> = {}) =>
  chatMessage({ id, author: NURLANOV, authorCabinetId: PEER_CABINET, ...over })

function at(minute: number): string {
  return new Date(Date.UTC(2026, 8, 28, 6, minute)).toISOString()
}

const shape = (items: ReturnType<typeof groupTranscript>) =>
  items.map((item) => item.messages.map((m) => m.id))

describe('groupTranscript', () => {
  it('should_join_messages_of_one_author_within_five_minutes', () => {
    const items = groupTranscript(
      [message(1, { createdAt: at(0) }), message(2, { createdAt: at(1) }), message(3, { createdAt: at(5) })],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1, 2, 3]])
    expect(items[0]).toMatchObject({ key: 1, newDay: true, unreadStart: false })
  })

  it('should_start_new_series_when_gap_reaches_five_minutes', () => {
    const items = groupTranscript(
      [message(1, { createdAt: at(0) }), message(2, { createdAt: at(5) })],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2]])
    expect(items[1].newDay).toBe(false)
  })

  it('should_start_new_series_when_author_changes', () => {
    const items = groupTranscript(
      [
        message(1, { createdAt: at(0) }),
        message(2, { createdAt: at(1), author: ASANOV, authorCabinetId: MY_CABINET }),
        message(3, { createdAt: at(2) }),
      ],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2], [3]])
  })

  it('should_start_new_series_when_author_was_moved_to_another_cabinet', () => {
    const items = groupTranscript(
      [
        message(1, { createdAt: at(0) }),
        message(2, { createdAt: at(1), authorCabinetId: MY_CABINET }),
      ],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2]])
  })

  it('should_split_series_at_midnight_in_bishkek_not_utc', () => {
    // 23:59 и 00:01 по Бишкеку (UTC+6) — разные дни, хотя в UTC это 28-е.
    const items = groupTranscript(
      [
        message(1, { createdAt: '2026-09-28T17:59:00.000Z' }),
        message(2, { createdAt: '2026-09-28T18:01:00.000Z' }),
      ],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2]])
    expect(items.map((item) => item.newDay)).toEqual([true, true])
  })

  it('should_keep_system_messages_and_former_employees_single', () => {
    const items = groupTranscript(
      [
        message(1, { createdAt: at(0) }),
        message(2, { createdAt: at(1), kind: 'system', author: null }),
        message(3, { createdAt: at(2) }),
        message(4, { createdAt: at(3), author: null }),
        message(5, { createdAt: at(4), author: null }),
      ],
      null,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2], [3], [4], [5]])
  })

  it('should_open_series_at_first_unread_from_peer_cabinet', () => {
    const items = groupTranscript(
      [message(1, { createdAt: at(0) }), message(2, { createdAt: at(1) }), message(3, { createdAt: at(2) })],
      2,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1], [2, 3]])
    expect(items.map((item) => item.unreadStart)).toEqual([false, true])
  })

  it('should_not_mark_unread_on_message_from_my_cabinet', () => {
    const mine = { author: ASANOV, authorCabinetId: MY_CABINET }
    const items = groupTranscript(
      [message(1, { createdAt: at(0), ...mine }), message(2, { createdAt: at(1), ...mine })],
      2,
      MY_CABINET,
    )
    expect(shape(items)).toEqual([[1, 2]])
    expect(items[0].unreadStart).toBe(false)
  })

  it('should_cap_series_length', () => {
    const total = SERIES_MAX_MESSAGES + 2
    const messages = Array.from({ length: total }, (_, i) =>
      message(i + 1, { createdAt: new Date(Date.UTC(2026, 8, 28, 6, 0, i)).toISOString() }),
    )
    const items = groupTranscript(messages, null, MY_CABINET)
    expect(items.map((item) => item.messages.length)).toEqual([SERIES_MAX_MESSAGES, 2])
    expect(items[1]).toMatchObject({ key: SERIES_MAX_MESSAGES + 1, newDay: false })
  })

  it('should_return_nothing_for_empty_transcript', () => {
    expect(groupTranscript([], null, MY_CABINET)).toEqual([])
  })
})

describe('sameItem', () => {
  it('should_match_a_regrouped_row_with_the_same_messages_only', () => {
    const first = message(1, { createdAt: at(0) })
    const second = message(2, { createdAt: at(1) })
    const before = groupTranscript([first, second], null, MY_CABINET)
    const again = groupTranscript([first, second], null, MY_CABINET)
    expect(again[0]).not.toBe(before[0])
    expect(sameItem(before[0], again[0])).toBe(true)

    const edited = groupTranscript([first, { ...second, body: 'правка' }], null, MY_CABINET)
    expect(sameItem(before[0], edited[0])).toBe(false)
    const grown = groupTranscript([first, second, message(3, { createdAt: at(2) })], null, MY_CABINET)
    expect(sameItem(before[0], grown[0])).toBe(false)
  })
})
