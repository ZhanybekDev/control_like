import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { clearObservedAccess, observedAccessState, resumeObservedAccess } from '@/shared/config'
import { renderWithProviders, stubFetchJson } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { RoomSummary } from '@/entities/chat'
import { ForwardDialog } from './forward-dialog'

const room = (id: number, number: string, name: string): RoomSummary => ({
  peer: { id, number, name },
  roomId: null,
  lastMessage: null,
  unread: 0,
  peerReadSeq: 0,
})

// Порядок сервера — по активности тредов.
const rooms: RoomSummary[] = [
  room(14, '7а', 'Склад ГСМ'),
  room(1, '1', 'Приёмная'),
  room(3, '10', 'Отдел кадров'),
  room(2, '3', 'Бухгалтерия'),
  room(20, '7б', 'Склад инвентаря'),
]

const stubRooms = () => stubFetchJson(rooms)

function renderDialog() {
  return renderWithProviders(
    <ToastProvider>
      <ForwardDialog source={{ messageIds: [70] }} onClose={() => undefined} />
    </ToastProvider>,
  )
}

describe('ForwardDialog', () => {
  afterEach(() => { vi.unstubAllGlobals(); clearObservedAccess() })

  it('should_put_the_cursor_into_the_message_field_not_the_search', async () => {
    stubRooms()
    renderDialog()
    const field = await screen.findByPlaceholderText('Добавить сообщение')
    await waitFor(() => expect(document.activeElement).toBe(field))
    expect(screen.getByRole('textbox', { name: 'Найти кабинет' })).not.toBe(document.activeElement)
  })

  it('should_list_cabinets_by_number_not_by_activity', async () => {
    stubRooms()
    renderDialog()
    await screen.findByText('Каб. 7а · Склад ГСМ')
    expect(screen.getAllByRole('checkbox').map((item) => item.textContent)).toEqual([
      'Каб. 1 · Приёмная',
      'Каб. 3 · Бухгалтерия',
      'Каб. 7а · Склад ГСМ',
      'Каб. 7б · Склад инвентаря',
      'Каб. 10 · Отдел кадров',
    ])
  })

  it('forwards from an inherited room into a permitted inherited destination using room IDs', async () => {
    resumeObservedAccess(observedAccessState().revision)
    const send = vi.fn()
    vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        send(url, JSON.parse(options.body as string))
        return Promise.resolve(new Response(JSON.stringify({ forwarded: 1 })))
      }
      const data = url.endsWith('/chat/me') ? { userId: 2, observationEnabled: true, cabinet: { id: 2 } }
        : url.includes('/chat/observed-rooms') ? { rooms: [{ roomId: 90, first: { id: 1, number: '1', name: 'Приёмная' }, second: { id: 3, number: '3', name: 'Бухгалтерия' }, canWrite: true }], nextCursor: null }
        : rooms
      return Promise.resolve(new Response(JSON.stringify(data)))
    }))
    renderWithProviders(<ToastProvider><ForwardDialog source={{ messageIds: [70] }} sourceRoomId={17} onClose={() => undefined} /></ToastProvider>)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: 'Каб. 1 · Приёмная ↔ Каб. 3 · Бухгалтерия' }))
    await user.click(screen.getByRole('button', { name: /Переслать.*1/ }))
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.stringContaining('/chat/observed-rooms/17/forward'), { messageIds: [70], peerCabinetIds: [], observedRoomIds: [90] }))
  })
})
