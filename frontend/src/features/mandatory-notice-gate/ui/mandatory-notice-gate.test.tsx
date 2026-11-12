import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MandatoryNoticeGate } from './mandatory-notice-gate'

const session = vi.hoisted(() => ({ mustChangePassword: false }))
vi.mock('@/entities/session', () => ({
  useCurrentUser: () => ({
    data: { id: 1, username: 'u', mustChangePassword: session.mustChangePassword },
  }),
}))

const PENDING = [
  { id: 7, kind: 'regular', title: 'Прочитать приказ', body: 'До пятницы', linkUrl: 'https://example.com/order', createdAt: '2026-11-11T00:00:00Z', startsAt: null, endsAt: null },
  { id: 8, kind: 'regular', title: 'Сдать отчёт', body: 'Через форму', linkUrl: null, createdAt: '2026-11-11T01:00:00Z', startsAt: null, endsAt: null },
]
const ZOOM = {
  id: 9,
  kind: 'zoom',
  title: 'Планёрка',
  body: '',
  linkUrl: 'https://us06web.zoom.us/j/85012345678',
  createdAt: '2026-11-11T02:00:00Z',
  startsAt: '2026-11-12T04:00:00Z',
  endsAt: '2026-11-12T05:00:00Z',
}

let pending: Record<string, unknown>[] = [...PENDING]
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'POST' && path.includes('/ack')) {
    const id = Number(path.match(/notices\/(\d+)\/ack/)![1])
    pending = pending.filter((notice) => notice.id !== id)
    return new Response(null, { status: 204 })
  }
  return new Response(JSON.stringify(pending))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  pending = [...PENDING]
  session.mustChangePassword = false
})

describe('MandatoryNoticeGate', () => {
  // Окно не закрыть ничем, кроме «Сделал»; после него — следующее.
  it('should_show_notices_one_by_one_until_each_is_done', async () => {
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate />)

    const dialog = await screen.findByRole('dialog', { name: /Прочитать приказ/ })
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Открыть ссылку/ })).toHaveAttribute(
      'href',
      'https://example.com/order',
    )
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: /Прочитать приказ/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Сделал' }))
    expect(await screen.findByRole('dialog', { name: /Сдать отчёт/ })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/notices/7/ack'),
      expect.objectContaining({ method: 'POST' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Сделал' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('should_wait_for_the_forced_password_change', async () => {
    session.mustChangePassword = true
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // Zoom-встреча: вместо «Сделал» — личная ссылка через сайт.
  it('should_send_into_zoom_through_the_personal_link', async () => {
    pending = [ZOOM]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate />)

    const link = await screen.findByRole('link', { name: /Войти в Zoom/ })
    expect(link.getAttribute('href')).toMatch(/\/notices\/9\/zoom$/)
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.queryByRole('button', { name: 'Сделал' })).not.toBeInTheDocument()
    expect(screen.getByText(/Начало в/)).toBeInTheDocument()

    fireEvent.click(link)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })
})
