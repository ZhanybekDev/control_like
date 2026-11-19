import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MiniAppSessionContext } from '../model/session'
import { MiniAppHome } from './home'

const SESSION = { userId: 5, fullName: 'Осмонова Анна', language: 'ru' }

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Ответы сервера по пути; возвращает пути, которые экран запросил. */
function stubApi(routes: Record<string, unknown>): string[] {
  const requested: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = new URL(String(url), 'http://localhost').pathname
      requested.push(path)
      const key = Object.keys(routes).find((route) => path.endsWith(route))
      if (key === undefined) throw new Error(`Неожиданный запрос ${path}`)
      return jsonResponse(routes[key])
    }),
  )
  return requested
}

const task = (id: number, status: string) => ({
  id,
  title: `Задание ${id}`,
  description: '',
  deadline: null,
  status,
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
  assignee: { id: 5, username: 'anna_k' },
  createdBy: { id: 7, username: 'boss' },
  assignedBy: { id: 7, username: 'boss' },
})

function renderHome() {
  renderWithProviders(
    <MiniAppSessionContext.Provider value={SESSION}>
      <MiniAppHome />
    </MiniAppSessionContext.Provider>,
  )
}

describe('MiniAppHome', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Главный экран отвечает, куда идти: не написан КПД, ждут задания, есть
  // непрочитанное — не открывая все три раздела.
  it('should_say_what_each_section_is_waiting_for', async () => {
    stubApi({
      '/kpd/me': { day: '2026-09-29', report: null, reportFormat: 'text', editedByAdmin: false },
      '/tasks': [task(1, 'Новое'), task(2, 'Принято')],
      '/chat/me': { userId: 5, cabinet: { id: 1, number: '1', name: 'Приёмная' } },
      '/chat/rooms': [{ unread: 2 }, { unread: 1 }],
    })
    renderHome()

    expect(screen.getByText('Здравствуйте, Осмонова Анна')).toBeInTheDocument()
    expect(await screen.findByText('Сегодня КПД ещё не написан')).toBeInTheDocument()
    expect(await screen.findByText('1 непринятое задание')).toBeInTheDocument()
    expect(await screen.findByText('3 непрочитанных сообщения')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /КПД/ })).toHaveAttribute('href', '/kpd')
    expect(screen.getByRole('link', { name: /Задания/ })).toHaveAttribute('href', '/tasks')
    expect(screen.getByRole('link', { name: /Чаты/ })).toHaveAttribute('href', '/chats')
  })

  it('should_say_all_is_done_when_nothing_waits', async () => {
    stubApi({
      '/kpd/me': { day: '2026-09-29', report: 'Сделал всё', reportFormat: 'text', editedByAdmin: false },
      '/tasks': [task(2, 'Принято')],
      '/chat/me': { userId: 5, cabinet: { id: 1, number: '1', name: 'Приёмная' } },
      '/chat/rooms': [{ unread: 0 }],
    })
    renderHome()

    expect(await screen.findByText('КПД за сегодня написан')).toBeInTheDocument()
    expect(await screen.findByText('Все задания приняты')).toBeInTheDocument()
    expect(await screen.findByText('Нет непрочитанных')).toBeInTheDocument()
  })

  // Судисполнителю «Написать КПД» не предлагается: текст ему закрыт.
  it('should_point_a_bailiff_to_the_video_report_on_the_site', async () => {
    stubApi({
      '/kpd/me': {
        day: '2026-09-29',
        report: null,
        reportFormat: 'text',
        editedByAdmin: false,
        mode: 'video',
      },
      '/tasks': [],
      '/chat/me': { userId: 5, cabinet: null },
    })
    renderHome()

    expect(await screen.findByText('КПД сдаётся видеоотчётом на сайте')).toBeInTheDocument()
    expect(screen.queryByText('Сегодня КПД ещё не написан')).not.toBeInTheDocument()
  })

  // Кабинет нужен только чатам: без него КПД и задания работают, а чаты
  // говорят, почему пусты, и треды не запрашивают.
  it('should_explain_chats_without_a_cabinet', async () => {
    const requested = stubApi({
      '/kpd/me': { day: '2026-09-29', report: null, reportFormat: 'text', editedByAdmin: false },
      '/tasks': [],
      '/chat/me': { userId: 5, cabinet: null },
    })
    renderHome()

    expect(await screen.findByText('Вам не назначен кабинет')).toBeInTheDocument()
    expect(requested).not.toContain('/api/chat/rooms')
    // Пустой список — не «всё принято»: принимать было нечего.
    expect(await screen.findByText('Вам заданий нет')).toBeInTheDocument()
  })
})
