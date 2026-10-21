import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ViewAccountPassword } from './view-account-password'

describe('ViewAccountPassword', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reveals a password on demand and hides it again', async () => {
    const fetchPassword = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ password: 'chosen-password' })))
    vi.stubGlobal('fetch', fetchPassword)
    renderWithProviders(<ViewAccountPassword kind="account" id={7} />)
    expect(fetchPassword).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Показать пароль' }))
    expect(await screen.findByText('chosen-password')).toBeInTheDocument()
    expect(fetchPassword.mock.calls[0][0]).toContain('/users/account/7/password')
    await userEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }))
    expect(screen.queryByText('chosen-password')).not.toBeInTheDocument()
  })

  it('explains when an old password cannot be recovered', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ password: null }))))
    renderWithProviders(<ViewAccountPassword kind="submission" id={7} />)
    await userEvent.click(screen.getByRole('button', { name: 'Показать пароль' }))
    expect(await screen.findByText(/Пароль недоступен/)).toBeInTheDocument()
  })
})
