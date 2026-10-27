import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ResetAccountPasswordButton } from './reset-account-password-button'

describe('ResetAccountPasswordButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lets_an_admin_set_a_new_password_without_the_current_password', async () => {
    const onSuccess = vi.fn()
    const requests: Array<{ url: string; method: string; body: unknown }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        requests.push({
          url: String(url),
          method: init?.method ?? 'GET',
          body: init?.body ? JSON.parse(String(init.body)) : null,
        })
        return new Response(null, { status: 204 })
      }),
    )
    renderWithProviders(
      <ResetAccountPasswordButton accountId={12} displayName="Иван Иванов" onSuccess={onSuccess} />,
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Изменить пароль' }),
    )
    await userEvent.type(
      screen.getByLabelText('Новый пароль', { selector: 'input' }),
      'newsecret',
    )
    await userEvent.type(screen.getByLabelText('Повторите пароль'), 'newsecret')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(requests[0]).toEqual({
        url: '/api/users/account/12/password',
        method: 'PATCH',
        body: { newPassword: 'newsecret' },
      }),
    )
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps_submit_disabled_until_both_passwords_match', async () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithProviders(
      <ResetAccountPasswordButton accountId={12} displayName="Иван Иванов" />,
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Изменить пароль' }),
    )
    const submit = screen.getByRole('button', { name: 'Сохранить' })
    await userEvent.type(
      screen.getByLabelText('Новый пароль', { selector: 'input' }),
      'newsecret',
    )
    await userEvent.type(screen.getByLabelText('Повторите пароль'), 'different')

    expect(submit).toBeDisabled()
    expect(screen.getByText('Пароли не совпадают.')).toBeInTheDocument()
  })
})
