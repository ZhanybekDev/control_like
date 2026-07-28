import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ChangePasswordButton } from './change-password-button'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('ChangePasswordButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_submit_the_new_password', async () => {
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
    renderWithProviders(<ChangePasswordButton />)

    await userEvent.click(
      screen.getByRole('button', { name: /Сменить пароль/ }),
    )
    await userEvent.type(screen.getByLabelText('Текущий пароль'), 'oldpass1')
    await userEvent.type(screen.getByLabelText('Новый пароль'), 'newpass123')
    await userEvent.type(
      screen.getByLabelText('Повторите пароль'),
      'newpass123',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(posted[0]).toEqual({
        currentPassword: 'oldpass1',
        newPassword: 'newpass123',
      }),
    )
  })

  it('should_keep_save_disabled_without_the_current_password_or_when_confirm_mismatches', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({})))
    renderWithProviders(<ChangePasswordButton />)

    await userEvent.click(
      screen.getByRole('button', { name: /Сменить пароль/ }),
    )
    const save = screen.getByRole('button', { name: 'Сохранить' })
    expect(save).toBeDisabled()

    // New + confirm match, but no current password → still disabled.
    await userEvent.type(screen.getByLabelText('Новый пароль'), 'newpass123')
    await userEvent.type(
      screen.getByLabelText('Повторите пароль'),
      'newpass123',
    )
    expect(save).toBeDisabled()

    // Add current password → enabled…
    await userEvent.type(screen.getByLabelText('Текущий пароль'), 'oldpass1')
    expect(save).toBeEnabled()
  })
})
