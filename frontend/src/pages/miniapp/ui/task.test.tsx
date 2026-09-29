import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MiniAppSessionContext } from '../model/session'
import { MiniAppTask } from './task'

const TASK = {
  id: 12,
  title: 'Сверить акты',
  description: 'Акты за август с бухгалтерией',
  deadline: '2099-10-01T00:00:00Z',
  status: 'Новое',
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
  assignee: { id: 5, username: 'anna_k' },
  createdBy: { id: 7, username: 'boss' },
  assignedBy: { id: 7, username: 'boss' },
}

function stubApi(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = String(url).includes('/comments') ? [] : TASK
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
}

function renderTask(route: string, viewerId: number) {
  renderWithProviders(
    <MiniAppSessionContext.Provider
      value={{ userId: viewerId, fullName: 'Осмонова Анна', language: 'ru' }}
    >
      <Routes>
        <Route path="/tasks" element={<p>tasks list</p>} />
        <Route path="/tasks/:id" element={<MiniAppTask />} />
      </Routes>
    </MiniAppSessionContext.Provider>,
    { route },
  )
}

describe('MiniAppTask', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // С телефона исполнитель двигает задание по статусам и пишет комментарии —
  // для этого Mini App и открывают из уведомления.
  it('should_let_the_assignee_move_the_task_and_comment', async () => {
    stubApi()
    renderTask('/tasks/12', 5)

    expect(await screen.findByText('Сверить акты')).toBeInTheDocument()
    expect(screen.getByText('Акты за август с бухгалтерией')).toBeInTheDocument()
    expect(screen.getByText(/Срок: /)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'В работе' })).toBeEnabled()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })

  // Выдавший не двигает чужую работу — он её принимает.
  it('should_offer_the_giver_to_accept_instead_of_moving', async () => {
    stubApi()
    renderTask('/tasks/12', 7)

    await screen.findByText('Сверить акты')
    expect(screen.queryByRole('button', { name: 'В работе' })).not.toBeInTheDocument()
  })

  it('should_send_a_broken_address_back_to_the_list', async () => {
    stubApi()
    renderTask('/tasks/abc', 5)
    expect(await screen.findByText('tasks list')).toBeInTheDocument()
  })
})
