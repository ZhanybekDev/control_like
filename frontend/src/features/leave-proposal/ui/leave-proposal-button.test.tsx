import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { LeaveProposalButton } from './leave-proposal-button'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('LeaveProposalButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_submit_the_typed_description_and_confirm', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return json({ id: 1 }, 201)
        }
        return json({})
      }),
    )
    renderWithProviders(<LeaveProposalButton />)

    await userEvent.click(
      screen.getByRole('button', { name: /Оставить предложение/ }),
    )
    await userEvent.type(
      screen.getByLabelText('Описание'),
      'Добавьте тёмную тему',
    )
    await userEvent.click(screen.getByRole('button', { name: /Отправить/ }))

    await waitFor(() =>
      expect(posted[0]).toEqual({ description: 'Добавьте тёмную тему' }),
    )
    expect(
      await screen.findByText(/Предложение отправлено/),
    ).toBeInTheDocument()
  })

  it('should_keep_submit_disabled_until_a_description_is_entered', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({})))
    renderWithProviders(<LeaveProposalButton />)

    await userEvent.click(
      screen.getByRole('button', { name: /Оставить предложение/ }),
    )
    expect(screen.getByRole('button', { name: /Отправить/ })).toBeDisabled()
  })
})
