import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MiniAppKpd } from './kpd'

function stubDays(days: unknown[]): string[] {
  const requested: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requested.push(String(url))
      return new Response(JSON.stringify({ days }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return requested
}

describe('MiniAppKpd', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Та же история, что «Мой КПД» на сайте: день написан или нет, и любой
  // открывается.
  it('should_list_my_days_and_open_each_one', async () => {
    stubDays([
      { date: '2026-08-27', state: 'reported', isWeekend: false },
      { date: '2026-08-26', state: 'missing', isWeekend: false },
    ])
    renderWithProviders(
      <Routes>
        <Route path="/kpd" element={<MiniAppKpd />} />
      </Routes>,
      { route: '/kpd?month=2026-08' },
    )

    expect(await screen.findByText('КПД сдан')).toBeInTheDocument()
    expect(screen.getByText('нет КПД')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /27\.08\.2026/ })).toHaveAttribute(
      'href',
      '/kpd/2026-08-27',
    )
  })

  // Месяц — в адресе: «назад» из дня возвращает к тому же месяцу.
  it('should_load_the_month_from_the_address', async () => {
    const requested = stubDays([])
    renderWithProviders(
      <Routes>
        <Route path="/kpd" element={<MiniAppKpd />} />
      </Routes>,
      { route: '/kpd?month=2026-08' },
    )

    expect(await screen.findByText(/В этом месяце/)).toBeInTheDocument()
    expect(requested[0]).toContain('/kpd/me/days?month=2026-08')
  })
})
