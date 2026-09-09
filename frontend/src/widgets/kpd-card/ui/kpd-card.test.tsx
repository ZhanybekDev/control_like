import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { KpdCard } from './kpd-card'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubToday(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => jsonResponse(body, status)),
  )
}

describe('KpdCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_invite_to_write_when_the_day_is_empty', async () => {
    stubToday({ day: '2026-09-09', report: null, reportFormat: 'text', editedByAdmin: false })
    renderWithProviders(<KpdCard />)

    expect(
      await screen.findByRole('link', { name: /Написать КПД/ }),
    ).toHaveAttribute('href', '/activity?tab=mine')
  })

  // Перечитать написанное — обычное дело, а ради этого открывать раздел незачем.
  it('should_show_the_text_already_written_today', async () => {
    stubToday({
      day: '2026-09-09',
      report: 'Разобрал заявки по контрактам',
      reportFormat: 'text',
      editedByAdmin: false,
    })
    renderWithProviders(<KpdCard />)

    expect(
      await screen.findByText('Разобрал заявки по контрактам'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Изменить/ })).toBeInTheDocument()
  })

  it('should_surface_a_failure_instead_of_an_empty_card', async () => {
    stubToday({ message: 'Сервер не ответил' }, 500)
    renderWithProviders(<KpdCard />)

    expect(await screen.findByText(/Сервер не ответил/)).toBeInTheDocument()
  })
})
