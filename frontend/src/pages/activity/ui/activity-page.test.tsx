import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ActivityPage } from './activity-page'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('ActivityPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function stubApi(): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes('/activity/days')
        ? jsonResponse({ days: [] })
        : jsonResponse({ month: '2026-08', rows: [] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('should_be_titled_kpd_because_that_is_what_the_section_is_about', async () => {
    stubApi()
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('heading', { name: 'КПД' }),
    ).toBeInTheDocument()
  })

  // Месяц живёт в оболочке и доходит до содержимого вкладки: иначе вкладка тянула бы
  // данные не за тот период, а человек не понял бы, почему цифры не сходятся с
  // выбором в шапке.
  it('should_pass_the_month_from_the_header_down_into_the_tab', async () => {
    const fetchMock = stubApi()
    renderWithProviders(<ActivityPage />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const requested = String(fetchMock.mock.calls[0][0])
    expect(requested).toMatch(/\/attendance\/activity\/days\?month=\d{4}-\d{2}/)
  })

  // Раздел открывается на ленте: ежедневный вопрос задают чаще месячного.
  it('should_open_on_the_day_feed_because_that_is_the_daily_question', async () => {
    stubApi()
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('tab', { name: 'По дням', selected: true }),
    ).toBeInTheDocument()
  })
})
