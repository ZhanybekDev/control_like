import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { LoginForm } from './login-form'

const SESSION = { id: 1, username: 'ivan', role: 'user', mustChangePassword: true }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('LoginForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_label_the_identifier_field_as_pin', () => {
    renderWithProviders(<LoginForm />)

    expect(screen.getByLabelText('ПИН')).toBeInTheDocument()
  })

  it('should_submit_the_typed_value_under_the_username_field', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
        }
        return json(SESSION)
      }),
    )
    renderWithProviders(<LoginForm />)

    await userEvent.type(screen.getByLabelText('ПИН'), '12345678901234')
    await userEvent.type(screen.getByLabelText('Пароль'), '123456')
    await userEvent.click(screen.getByRole('button', { name: /Войти/ }))

    // The wire field stays `username` — the backend decides PIN-vs-username.
    await waitFor(() =>
      expect(posted[0]).toEqual({
        username: '12345678901234',
        password: '123456',
      }),
    )
  })
})
