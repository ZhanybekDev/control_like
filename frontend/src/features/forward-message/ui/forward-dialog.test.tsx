import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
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
  afterEach(() => vi.unstubAllGlobals())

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
})
