import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Account } from '@/entities/account'
import { AccountRoleSelect } from './account-role-select'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const account: Account = {
  id: 5,
  username: 'ivan',
  fullName: 'Иван Иванов',
  pssiName: 'ПССИ',
  position: null,
  pin: null,
  birthDate: null,
  telegramUsername: null,
  telegramChatId: null,
  phone: '+996700000000',
  isActive: true,
  role: 'user',
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: '',
  updatedAt: '',
}

describe('AccountRoleSelect', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should default to «Пользователь» for an account with no login', () => {
    renderWithProviders(
      <AccountRoleSelect
        account={{ ...account, role: undefined }}
        currentUsername="admin"
      />,
    )

    expect(screen.getByRole('combobox')).toHaveValue('user')
  })

  it('should show «Администратор» when the account is an admin', () => {
    renderWithProviders(
      <AccountRoleSelect
        account={{ ...account, role: 'admin' }}
        currentUsername="admin"
      />,
    )

    expect(screen.getByRole('combobox')).toHaveValue('admin')
  })

  it('should disable the dropdown for the current user (no self-demotion)', () => {
    renderWithProviders(
      <AccountRoleSelect account={account} currentUsername="ivan" />,
    )

    expect(screen.getByRole('combobox')).toBeDisabled()
  })

  it('should PATCH the account role on change', async () => {
    let patched: { url: string; method?: string } | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) => {
        patched = { url: String(url), method: options?.method }
        return jsonResponse({ ...account, role: 'admin' })
      }),
    )

    renderWithProviders(
      <AccountRoleSelect account={account} currentUsername="admin" />,
    )
    await userEvent.selectOptions(screen.getByRole('combobox'), 'admin')

    await waitFor(() => expect(patched).toBeDefined())
    expect(patched?.url).toContain('/accounts/5/role')
    expect(patched?.method).toBe('PATCH')
  })
})
