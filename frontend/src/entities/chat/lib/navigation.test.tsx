import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { threadEntryState, useBackToChatList } from './navigation'

function Thread() {
  const back = useBackToChatList()
  return <button onClick={back}>назад</button>
}

function Where() {
  const { pathname } = useLocation()
  return (
    <p>
      {pathname} {useNavigationType()}
    </p>
  )
}

function renderAt(entries: Parameters<typeof MemoryRouter>[0]['initialEntries']) {
  render(
    <MemoryRouter initialEntries={entries} initialIndex={1}>
      <Routes>
        <Route path="/chats/:cabinet" element={<Thread />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('useBackToChatList', () => {
  // Со списка — шаг назад по истории: системное «назад» потом не вернёт в тред.
  it('should_step_back_in_history_when_the_thread_was_opened_from_the_list', () => {
    renderAt(['/chats', { pathname: '/chats/3', state: threadEntryState('/chats') }])
    fireEvent.click(screen.getByRole('button', { name: 'назад' }))
    expect(screen.getByText('/chats POP')).toBeInTheDocument()
  })

  // Из уведомления или со страницы задачи — тред меняется на список, откуда
  // пришли — остаётся на шаг назад.
  it('should_replace_the_thread_with_the_list_when_it_was_opened_by_a_link', () => {
    renderAt(['/tasks/5', '/chats/3'])
    fireEvent.click(screen.getByRole('button', { name: 'назад' }))
    expect(screen.getByText('/chats REPLACE')).toBeInTheDocument()
  })

  it('should_mark_only_a_jump_straight_from_the_list', () => {
    expect(threadEntryState('/chats')).toEqual({ fromChatList: true })
    expect(threadEntryState('/chats/12')).toBeUndefined()
    expect(threadEntryState('/tasks/5')).toBeUndefined()
  })
})
