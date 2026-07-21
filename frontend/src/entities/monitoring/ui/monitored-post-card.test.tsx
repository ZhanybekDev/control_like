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
      jsonResponse({ recipients: 3 }),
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
