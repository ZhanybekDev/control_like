import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, within } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { renderWithProviders, stubFetchJson } from '@/shared/lib/test-utils'
import type { RoomSummary } from '@/entities/chat'
import { chatMessage } from '@/entities/chat/lib/test-fixtures'
import { NewChatButton } from './new-chat-button'
import { RoomList } from './room-list'

const MY_CABINET = 1

const message = (text: string) => chatMessage({ body: text })

function room(id: number, number: string, name: string, last: string | null): RoomSummary {
  return {
    peer: { id, number, name },
    roomId: last === null ? null : id * 10,
    lastMessage: last === null ? null : message(last),
    unread: 0,
    peerReadSeq: 0,
  }
}

// Порядок сервера — по активности: 10 впереди 3.
const rooms: RoomSummary[] = [
  room(3, '10', 'Отдел кадров', 'Приказ готов'),
  room(2, '3', 'Бухгалтерия', 'Акты сверены'),
  room(14, '7а', 'Склад ГСМ', null),
  room(4, '12', 'Юридический отдел', null),
]

const stubRooms = () => stubFetchJson(rooms)

function Location() {
  return <p data-testid="location">{decodeURIComponent(useLocation().pathname)}</p>
}

function renderAt(route: string) {
  return renderWithProviders(
    <Routes>
      {['/chats', '/chats/:cabinet'].map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <>
              <NewChatButton />
              <RoomList myCabinetId={MY_CABINET} />
              <Location />
            </>
          }
        />
      ))}
    </Routes>,
    { route },
  )
}

const threadLinks = () =>
  within(screen.getByRole('navigation', { name: 'Чаты кабинетов' }))
    .getAllByRole('link')
    .map((link) => decodeURIComponent(link.getAttribute('href') ?? ''))

describe('RoomList', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_list_only_threads_with_messages', async () => {
    stubRooms()
    renderAt('/chats')
    await screen.findByText('Каб. 10 · Отдел кадров')
    expect(threadLinks()).toEqual(['/chats/10', '/chats/3'])
  })

  it('should_keep_the_open_thread_in_the_list_even_without_messages', async () => {
    stubRooms()
    renderAt('/chats/7а')
    await screen.findByText('Каб. 7а · Склад ГСМ')
    expect(threadLinks()).toEqual(['/chats/10', '/chats/3', '/chats/7а'])
  })

  it('should_have_no_search_of_its_own', async () => {
    stubRooms()
    renderAt('/chats')
    await screen.findByText('Каб. 10 · Отдел кадров')
    // Кабинет без переписки находится поиском в «Новом чате», а не над списком.
    expect(screen.queryByRole('textbox', { name: 'Найти кабинет' })).toBeNull()
  })
})

describe('NewChatButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_every_cabinet_by_number_and_open_the_picked_one', async () => {
    stubRooms()
    const user = userEvent.setup()
    renderAt('/chats')
    await user.click(screen.getByRole('button', { name: 'Новый чат' }))

    const picker = await screen.findByRole('list', { name: 'Новый чат' })
    await within(picker).findByText('Каб. 3 · Бухгалтерия')
    expect(within(picker).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Каб. 3 · Бухгалтерия',
      'Каб. 7а · Склад ГСМ',
      'Каб. 10 · Отдел кадров',
      'Каб. 12 · Юридический отдел',
    ])

    await user.click(within(picker).getByText('Каб. 7а · Склад ГСМ'))
    expect(screen.getByTestId('location')).toHaveTextContent('/chats/7а')
  })

  it('should_open_the_only_match_on_enter', async () => {
    stubRooms()
    const user = userEvent.setup()
    renderAt('/chats')
    await user.click(screen.getByRole('button', { name: 'Новый чат' }))
    await screen.findByRole('list', { name: 'Новый чат' })
    await user.keyboard('гсм{Enter}')
    expect(screen.getByTestId('location')).toHaveTextContent('/chats/7а')
  })
})
