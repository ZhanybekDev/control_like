import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Task, TaskStatus } from '@/entities/task'
import { TaskPage } from './task-page'

const ANNA = { id: 1, username: 'anna' }
const IVAN = { id: 2, username: 'ivan' }

function task(status: TaskStatus, over: Partial<Task> = {}): Task {
  return {
    id: 7,
    title: 'Собрать отчёт',
    description: 'По итогам недели',
    deadline: null,
    status,
    createdAt: '2026-07-20T10:00:00.000Z',
    updatedAt: '2026-07-20T10:00:00.000Z',
    assignee: IVAN,
    createdBy: ANNA,
    assignedBy: ANNA,
    ...over,
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch(viewer: typeof ANNA, current: Task) {
  const patched: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/auth/me'))
        return json({ ...viewer, role: 'user', mustChangePassword: false })
      if (init?.method === 'PATCH') {
        patched.push(JSON.parse(String(init.body)))
        return json(current)
      }
      if (url.includes('/tasks/7/comments')) return json([])
      if (url.includes('/tasks/7')) return json(current)
      return json({ message: `unexpected ${url}` }, 500)
    }),
  )
  return patched
}

// The route carries the id, so the page must be rendered under a matching path.
function renderTask() {
  window.history.pushState({}, '', '/tasks/7')
  return renderWithProviders(<TaskPage />)
}

vi.mock('react-router-dom', async () => {
  const actual =
    await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useParams: () => ({ id: '7' }) }
})

describe('TaskPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_show_the_task_with_its_participants', async () => {
    stubFetch(ANNA, task('Новое'))
    renderTask()

    expect(await screen.findByText('По итогам недели')).toBeInTheDocument()
    expect(screen.getByText('Исполнитель')).toBeInTheDocument()
    expect(screen.getAllByText('ivan').length).toBeGreaterThan(0)
  })

  it('should_offer_status_buttons_to_the_assignee_only', async () => {
    stubFetch(IVAN, task('Новое'))
    renderTask()

    expect(await screen.findByRole('button', { name: 'В работе' })).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: /Принять задание/ }),
    ).not.toBeInTheDocument()
  })

  it('should_offer_acceptance_to_the_giver_once_completed', async () => {
    const patched = stubFetch(ANNA, task('Выполнено'))
    renderTask()

    await userEvent.click(
      await screen.findByRole('button', { name: /Принять задание/ }),
    )
    await waitFor(() => expect(patched[0]).toEqual({ status: 'Принято' }))
  })

  it('should_not_offer_acceptance_before_the_work_is_completed', async () => {
    stubFetch(ANNA, task('В работе'))
    renderTask()

    await screen.findByText('По итогам недели')
    expect(
      screen.queryByRole('button', { name: /Принять задание/ }),
    ).not.toBeInTheDocument()
  })

  it('should_hide_every_action_but_delete_once_accepted', async () => {
    stubFetch(ANNA, task('Принято'))
    renderTask()

    expect(await screen.findByRole('button', { name: /Удалить/ })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Изменить/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'В работе' }),
    ).not.toBeInTheDocument()
  })

  it('should_not_offer_edit_or_delete_to_an_assignee_who_is_not_an_owner', async () => {
    stubFetch(IVAN, task('Новое'))
    renderTask()

    await screen.findByText('По итогам недели')
    expect(
      screen.queryByRole('button', { name: /Изменить/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Удалить/ }),
    ).not.toBeInTheDocument()
  })

  it('should_show_the_error_state_when_the_task_cannot_be_read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/auth/me'))
          return json({ ...ANNA, role: 'user', mustChangePassword: false })
        if (url.includes('/comments')) return json([])
        return json({ message: 'Нет доступа к этому заданию' }, 403)
      }),
    )
    renderTask()

    expect(
      await screen.findByText('Нет доступа к этому заданию'),
    ).toBeInTheDocument()
  })
})
