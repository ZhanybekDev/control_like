import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AppHeader } from './app-header'

function stubApi(account: { fullName: string } | null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const body = url.includes('/accounts/me')
        ? account
        : { id: 1, username: 'ivanov', role: 'user', mustChangePassword: false }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
}

describe('AppHeader', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_show_full_name_when_account_is_linked', async () => {
    stubApi({ fullName: 'Иванов Иван Иванович' })

    renderWithProviders(<AppHeader onMenu={() => {}} />)

    expect(
      await screen.findByRole('link', { name: /Иванов Иван Иванович/ }),
    ).toHaveAttribute('href', '/')
  })

  it('should_fall_back_to_login_when_account_is_missing', async () => {
    stubApi(null)

    renderWithProviders(<AppHeader onMenu={() => {}} />)

    expect(await screen.findByRole('link', { name: /ivanov/ })).toBeInTheDocument()
  })

  it('should_open_the_proposal_dialog_from_the_header', async () => {
    stubApi({ fullName: 'Иванов Иван Иванович' })

    renderWithProviders(<AppHeader onMenu={() => {}} />)
    await userEvent.click(
      screen.getByRole('button', { name: 'Оставить предложение' }),
    )

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('should_call_onMenu_when_the_burger_is_pressed', async () => {
    stubApi(null)
    const onMenu = vi.fn()

    renderWithProviders(<AppHeader onMenu={onMenu} />)
    await userEvent.click(screen.getByRole('button', { name: 'Открыть меню' }))

    expect(onMenu).toHaveBeenCalledTimes(1)
  })
})
