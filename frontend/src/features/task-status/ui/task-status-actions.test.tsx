import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Task, TaskStatus } from '@/entities/task'
import { TaskStatusActions } from './task-status-actions'

const ANNA = { id: 1, username: 'anna' }
const IVAN = { id: 2, username: 'ivan' }

// anna gives ivan the task, so anna is the giver and ivan the assignee.
function task(status: TaskStatus): Task {
  return {
    id: 7,
    title: 'Отчёт',
    description: '',
    deadline: null,
    status,
    createdAt: '2026-07-20T10:00:00.000Z',
    updatedAt: '2026-07-20T10:00:00.000Z',
    assignee: IVAN,
    createdBy: ANNA,
    assignedBy: ANNA,
  }
}

function stubFetch() {
  const patched: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') patched.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify(task('В работе')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return patched
}

describe('TaskStatusActions', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_the_three_open_statuses_to_the_assignee', () => {
    stubFetch()
    renderWithProviders(
      <TaskStatusActions task={task('Новое')} viewerId={IVAN.id} />,
    )

    for (const label of ['Новое', 'В работе', 'Выполнено']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
    }
  })

  it('should_disable_the_status_the_task_already_has', () => {
    stubFetch()
    renderWithProviders(
      <TaskStatusActions task={task('В работе')} viewerId={IVAN.id} />,
    )

    expect(screen.getByRole('button', { name: 'В работе' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Выполнено' })).toBeEnabled()
  })

  it('should_let_the_assignee_move_a_status_backwards', async () => {
    const patched = stubFetch()
    renderWithProviders(
      <TaskStatusActions task={task('Выполнено')} viewerId={IVAN.id} />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'В работе' }))
    await waitFor(() => expect(patched[0]).toEqual({ status: 'В работе' }))
  })

  it('should_render_nothing_for_a_viewer_with_no_action_available', () => {
    stubFetch()
    // The giver cannot move an open status, and cannot accept until it is done.
    const { container } = renderWithProviders(
      <TaskStatusActions task={task('Новое')} viewerId={ANNA.id} />,
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('should_render_nothing_once_the_task_is_accepted', () => {
    stubFetch()
    const { container } = renderWithProviders(
      <TaskStatusActions task={task('Принято')} viewerId={IVAN.id} />,
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('should_surface_a_rejected_status_change', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: 'Задание уже принято' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    )
    renderWithProviders(
      <TaskStatusActions task={task('Новое')} viewerId={IVAN.id} />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'В работе' }))
    expect(await screen.findByText('Задание уже принято')).toBeInTheDocument()
  })
})
