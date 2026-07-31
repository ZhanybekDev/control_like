import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Account } from '@/entities/account'
import { CalendarPage } from './calendar-page'

function account(overrides: Partial<Account> & { id: number }): Account {
  return {
    username: `user${overrides.id}`,
    fullName: `Иванов ${overrides.id}`,
    pssiName: 'ПССИ',
    position: null,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    phone: '+996700000000',
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// Один общий стаб на три эндпоинта, которые дёргает страница.
function stubApi({
  accounts,
  me,
  role = 'user',
  accountsStatus = 200,
}: {
  accounts: Account[]
  me: Account | null
  role?: 'admin' | 'user'
  accountsStatus?: number
}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/accounts/me')) return jsonResponse(me)
      if (url.includes('/accounts')) {
        return accountsStatus === 200
          ? jsonResponse(accounts)
          : jsonResponse({ message: 'boom' }, accountsStatus)
      }
      if (url.includes('/auth/me')) {
        return jsonResponse({
          id: 1,
          username: 'u',
          role,
          mustChangePassword: false,
        })
      }
      return jsonResponse(null)
    }),
  )
}

describe('CalendarPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_show_an_explicit_error_instead_of_an_empty_grid', async () => {
    stubApi({ accounts: [], me: null, accountsStatus: 500 })
    renderWithProviders(<CalendarPage />)

    expect(
      await screen.findByText('Не удалось загрузить список сотрудников.'),
    ).toBeInTheDocument()
  })

  it('should_render_the_month_view_by_default', async () => {
    stubApi({ accounts: [account({ id: 1 })], me: null })
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByRole('tab', { name: 'Месяц' })).toHaveAttribute(
      'data-state',
      'active',
    )
  })

  it('should_prompt_a_user_whose_own_birth_date_is_missing', async () => {
    stubApi({
      accounts: [account({ id: 1 })],
      me: account({ id: 1, birthDate: null }),
    })
    renderWithProviders(<CalendarPage />)

    expect(
      await screen.findByText(/У вас не указана дата рождения/),
    ).toBeInTheDocument()
  })

  it('should_not_prompt_when_the_birth_date_is_set', async () => {
    stubApi({
      accounts: [account({ id: 1, birthDate: '1990-06-15' })],
      me: account({ id: 1, birthDate: '1990-06-15' }),
    })
    renderWithProviders(<CalendarPage />)

    await screen.findByRole('tab', { name: 'Месяц' })

    expect(
      screen.queryByText(/У вас не указана дата рождения/),
    ).not.toBeInTheDocument()
  })

  it('should_show_the_aggregate_counter_only_to_admins', async () => {
    stubApi({
      accounts: [account({ id: 1 }), account({ id: 2 })],
      me: account({ id: 1, birthDate: '1990-06-15' }),
      role: 'admin',
    })
    renderWithProviders(<CalendarPage />)

    expect(
      await screen.findByText(/У 2 из 2 человек не указана дата рождения/),
    ).toBeInTheDocument()
  })

  it('should_hide_the_aggregate_counter_from_regular_users', async () => {
    stubApi({
      accounts: [account({ id: 1 }), account({ id: 2 })],
      me: account({ id: 1, birthDate: '1990-06-15' }),
      role: 'user',
    })
    renderWithProviders(<CalendarPage />)

    await screen.findByRole('tab', { name: 'Месяц' })

    expect(
      screen.queryByText(/не указана дата рождения/),
    ).not.toBeInTheDocument()
  })

  it('should_switch_to_the_year_view_and_drill_back_into_a_month', async () => {
    stubApi({ accounts: [account({ id: 1 })], me: null })
    renderWithProviders(<CalendarPage />)

    await userEvent.click(await screen.findByRole('tab', { name: 'Год' }))

    const march = await screen.findByRole('button', { name: /^Март/ })
    await userEvent.click(march)

    // Клик по мини-месяцу возвращает в режим «Месяц» именно на этот месяц.
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Месяц' })).toHaveAttribute(
        'data-state',
        'active',
      )
    })
    expect(screen.getByText(/^Март \d{4}$/)).toBeInTheDocument()
  })

  it('should_keep_the_upcoming_panel_visible_in_both_views', async () => {
    stubApi({ accounts: [account({ id: 1 })], me: null })
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByText('Ближайшие')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Год' }))

    expect(screen.getByText('Ближайшие')).toBeInTheDocument()
  })
})
