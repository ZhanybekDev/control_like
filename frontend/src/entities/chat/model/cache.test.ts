import { describe, expect, it, vi } from 'vitest'
import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query'
import { flattenHistory, markDeleted, upsertMessage } from './cache'
import { chatMessage } from '../lib/test-fixtures'
import { chatKeys, type HistoryData } from './queries'
import type { ChatMessage } from './types'

const PEER = 3

const message = (id: number, seq: number, over: Partial<ChatMessage> = {}) =>
  chatMessage({ id, seq, ...over })

function seeded(pages: ChatMessage[][]): QueryClient {
  const qc = new QueryClient()
  qc.setQueryData<HistoryData>(chatKeys.history(PEER), {
    pages: pages.map((messages) => ({ messages, hasMore: false })),
    pageParams: pages.map(() => undefined),
  })
  return qc
}

const history = (qc: QueryClient) =>
  flattenHistory(qc.getQueryData<HistoryData>(chatKeys.history(PEER)))

describe('chat history cache', () => {
  // Тред открыт — на историю подписан useHistory, как здесь наблюдатель.
  it('should_add_a_message_that_arrives_while_the_first_page_loads', async () => {
    const qc = new QueryClient()
    const database = [message(1, 1)]
    let calls = 0
    const observer = new InfiniteQueryObserver(qc, {
      queryKey: chatKeys.history(PEER),
      initialPageParam: null as number | null,
      getNextPageParam: () => undefined,
      queryFn: async () => {
        calls += 1
        // Снимок базы — в момент запроса, ответ — чуть позже.
        const snapshot = [...database]
        await new Promise((resolve) => setTimeout(resolve, 5))
        return { messages: snapshot, hasMore: false }
      },
    })
    const unsubscribe = observer.subscribe(() => undefined)
    database.push(message(2, 2))
    upsertMessage(qc, PEER, message(2, 2))
    await vi.waitFor(() => expect(history(qc).map((item) => item.id)).toEqual([1, 2]))
    // Без второго запроса: сообщение уже пришло сокетом.
    expect(calls).toBe(1)
    unsubscribe()
  })

  it('should_append_a_new_message_to_the_freshest_page', () => {
    const qc = seeded([[message(1, 1)]])
    upsertMessage(qc, PEER, message(2, 2))
    expect(history(qc).map((item) => item.id)).toEqual([1, 2])
  })

  it('should_not_duplicate_a_message_that_arrives_from_the_socket_and_the_response', () => {
    const qc = seeded([[message(1, 1)]])
    upsertMessage(qc, PEER, message(2, 2))
    upsertMessage(qc, PEER, message(2, 2))
    expect(history(qc)).toHaveLength(2)
  })

  it('should_update_an_edited_message_and_the_quotes_of_it_in_replies', () => {
    const reply = message(2, 2, {
      replyTo: {
        id: 1,
        seq: 1,
        kind: 'text',
        body: 'сообщение 1',
        authorId: 5,
        authorName: 'Асанов Бакыт',
        authorCabinetId: 1,
        deleted: false,
        attachmentKind: null,
      },
    })
    const qc = seeded([[message(1, 1), reply]])
    upsertMessage(qc, PEER, message(1, 1, { body: 'исправлено', editedAt: '2026-09-28T11:05:00.000Z' }))
    const [edited, quoting] = history(qc)
    expect(edited.body).toBe('исправлено')
    expect(quoting.replyTo).toMatchObject({ body: 'исправлено', authorId: 5 })
  })

  it('should_leave_out_a_message_from_the_unloaded_past', () => {
    const qc = seeded([[message(10, 10)]])
    upsertMessage(qc, PEER, message(3, 3))
    expect(history(qc).map((item) => item.id)).toEqual([10])
  })

  it('should_blank_a_deleted_message_at_once', () => {
    const qc = seeded([[message(1, 1, { attachments: [] })]])
    markDeleted(qc, PEER, 1)
    const [deleted] = history(qc)
    expect(deleted.body).toBe('')
    expect(deleted.deletedAt).not.toBeNull()
  })

  it('should_order_messages_by_number_even_if_pages_arrive_out_of_order', () => {
    const qc = seeded([[message(3, 3), message(2, 2)], [message(1, 1)]])
    expect(history(qc).map((item) => item.seq)).toEqual([1, 2, 3])
  })
})
