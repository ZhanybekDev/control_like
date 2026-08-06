import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MonitoredPostCard } from './monitored-post-card'
import type { MonitoredPostSummary } from '../model/types'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const post: MonitoredPostSummary = {
  id: 1,
  shortcode: 'ABC',
  postUrl: 'https://www.instagram.com/p/ABC/',
  mediaType: 'post',
  caption: 'Hello',
  // No thumbnail → the card renders a placeholder instead of fetching a blob.
  hasThumbnail: false,
  totalLikes: 12345,
  commentCount: 678,
  likersFetched: 100,
  lastCheckedAt: null,
  checked: 5,
  notLikedCount: 2,
  unknownCount: 0,
  partial: false,
}

// Separator-agnostic: ru-RU groups with a non-breaking space, so compare digits.
const digits = (el: HTMLElement): string => el.textContent?.replace(/\D/g, '') ?? ''

describe('MonitoredPostCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should show likes and comments counts', async () => {
    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)

    expect(digits(await screen.findByLabelText('Лайки'))).toBe('12345')
    expect(digits(await screen.findByLabelText('Комментарии'))).toBe('678')
  })

  it('sends a Telegram reminder after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ recipients: 3, failed: 0 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /отправить напоминание/i }),
    )

    expect(await screen.findByText(/Отправлено: 3/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/monitoring/1/remind')
    expect(init?.method).toBe('POST')
  })

  // Та же честность, что и у напоминания о комментарии: 429 уходит в failed.
  it('reports undelivered post reminders', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({ recipients: 3, failed: 2 }),
      ),
    )

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /отправить напоминание/i }),
    )

    expect(await screen.findByText(/не доставлено: 2/)).toBeInTheDocument()
  })

  it('reminds only the people who have not commented', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ status: 'sent', recipients: 2, failed: 0, unreachable: 0 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(await screen.findByText(/Отправлено: 2/)).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/monitoring/1/remind-comments')
    expect(init?.method).toBe('POST')
  })

  // Пока проверки не было, «не комментировал» истинно для всех — сервер
  // отказывает, и карточка обязана объяснить, что делать дальше.
  it('explains that the post must be refreshed before reminding', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({ status: 'never-checked' })),
    )

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(
      await screen.findByText(/Пост ещё не проверялся/i),
    ).toBeInTheDocument()
  })

  it('reports that everyone has already commented', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({ status: 'everyone-commented' }),
      ),
    )

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(
      await screen.findByText('Все прокомментировали — напоминать некому.'),
    ).toBeInTheDocument()
  })

  // Отправили, но часть людей недосягаема — это не чистый успех.
  it('reports non-commenters that have no bot chat', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({
          status: 'sent',
          recipients: 2,
          failed: 0,
          unreachable: 3,
        }),
      ),
    )

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(
      await screen.findByText(/без чата с ботом: 3/),
    ).toBeInTheDocument()
  })

  // 429 от Telegram уходит в failed, а не в исключение: без этой строки
  // «Отправлено: 2» из четырёх читалось бы как полный успех.
  it('reports undelivered comment reminders', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({
          status: 'sent',
          recipients: 2,
          failed: 2,
          unreachable: 0,
        }),
      ),
    )

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(await screen.findByText(/не доставлено: 2/)).toBeInTheDocument()
  })

  it('does not send the comment reminder when the confirmation is dismissed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const fetchMock = vi.fn(async () => jsonResponse({ status: 'sent' }))
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /напомнить о комментарии/i }),
    )

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not send when the confirmation is dismissed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const fetchMock = vi.fn(async () => jsonResponse({ recipients: 3 }))
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />)
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('button', { name: /отправить напоминание/i }),
    )

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
