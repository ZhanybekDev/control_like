import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ChangePasswordForm } from './change-password-form'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('ChangePasswordForm — forced (requireCurrent=false)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_omit_the_current_password_field_and_submit_only_the_new_one', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
        }
        return json({})
      }),
    )
    renderWithProviders(<ChangePasswordForm requireCurrent={false} />)

    // The current-password field is not rendered in the forced flow.
    expect(screen.queryByLabelText('Текущий пароль')).toBeNull()

    await userEvent.type(screen.getByLabelText('Новый пароль'), 'newpass123')
    await userEvent.type(
      screen.getByLabelText('Повторите пароль'),
      'newpass123',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(posted[0]).toEqual({ newPassword: 'newpass123' }),
    )
  })
})
