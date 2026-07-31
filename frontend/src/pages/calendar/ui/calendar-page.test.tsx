import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '@/entities/account'
import { CalendarPage } from './calendar-page'

function account(overrides: Partial<Account> & { id: number }): Account {
  return {
    username: `user${overrides.id}`,
    fullName: `Иванов ${overrides.id}`,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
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

// Страница ходит ровно в один эндпоинт — список аккаунтов.
function stubAccounts(accounts: Account[], status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      status === 200
        ? jsonResponse(accounts)
        : jsonResponse({ message: 'boom' }, status),
    ),
  )
}

describe('CalendarPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_show_an_explicit_error_instead_of_an_empty_grid', async () => {
    stubAccounts([], 500)
    renderWithProviders(<CalendarPage />)

    expect(
      await screen.findByText('Не удалось загрузить список сотрудников.'),
    ).toBeInTheDocument()
  })

  it('should_render_the_month_view_by_default', async () => {
    stubAccounts([account({ id: 1 })])
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByRole('tab', { name: 'Месяц' })).toHaveAttribute(
      'data-state',
      'active',
    )
  })

  // Люди без даты рождения просто не показываются — ни в сетке, ни отдельным
  // напоминанием. Упоминаний незаполненных дат на странице быть не должно.
  it('should_stay_silent_about_people_without_a_birth_date', async () => {
    stubAccounts([
      account({ id: 1, fullName: 'Иванов Иван', birthDate: null }),
      account({ id: 2, fullName: 'Петров Пётр', birthDate: null }),
    ])
    renderWithProviders(<CalendarPage />)

    await screen.findByRole('tab', { name: 'Месяц' })

    expect(
      screen.queryByText(/не указана дата рождения/),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Иванов')).not.toBeInTheDocument()
    expect(
      screen.getAllByText('В этом месяце дней рождения нет.').length,
    ).toBeGreaterThan(0)
  })

  it('should_show_only_people_who_have_a_birth_date', async () => {
    stubAccounts([
      account({ id: 1, fullName: 'Сдатой Сергей', birthDate: '1990-07-20' }),
      account({ id: 2, fullName: 'Бездаты Борис', birthDate: null }),
    ])
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByText('Сдатой Сергей')).toBeInTheDocument()
    expect(screen.queryByText('Бездаты Борис')).not.toBeInTheDocument()
  })

  // В проде есть региональные ПССИ — календарь ведётся только по ЦА.
  it('should_show_central_office_people_only', async () => {
    stubAccounts([
      account({
        id: 1,
        fullName: 'Центральный Центр',
        birthDate: '1990-07-20',
      }),
      account({
        id: 2,
        fullName: 'Ошский Октябрь',
        birthDate: '1991-07-21',
        pssiName: 'ПССИ Ош',
      }),
    ])
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByText('Центральный')).toBeInTheDocument()
    expect(screen.queryByText('Ошский')).not.toBeInTheDocument()
  })

  it('should_switch_to_the_year_view_and_drill_back_into_a_month', async () => {
    stubAccounts([account({ id: 1 })])
    renderWithProviders(<CalendarPage />)

    await userEvent.click(await screen.findByRole('tab', { name: 'Год' }))

    await userEvent.click(await screen.findByRole('button', { name: /^Март/ }))

    // Клик по мини-месяцу возвращает в режим «Месяц» именно на этот месяц.
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Месяц' })).toHaveAttribute(
        'data-state',
        'active',
      )
    })
    expect(screen.getByText(/^Март \d{4}$/)).toBeInTheDocument()
  })

  it('should_keep_the_month_panel_visible_in_both_views', async () => {
    stubAccounts([account({ id: 1 })])
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByText('В этом месяце')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Год' }))

    expect(screen.getByText('В этом месяце')).toBeInTheDocument()
  })

  // Панель следует за сеткой: пролистал месяц — список перестроился.
  it('should_follow_the_browsed_month', async () => {
    stubAccounts([
      account({ id: 1, fullName: 'Июльский Иван', birthDate: '1990-07-20' }),
      account({ id: 2, fullName: 'Августов Артём', birthDate: '1990-08-05' }),
    ])
    renderWithProviders(<CalendarPage />)

    expect(await screen.findByText('Июльский Иван')).toBeInTheDocument()
    expect(screen.queryByText('Августов Артём')).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole('button', { name: 'Следующий месяц' }),
    )

    expect(await screen.findByText('Августов Артём')).toBeInTheDocument()
    expect(screen.queryByText('Июльский Иван')).not.toBeInTheDocument()
  })
})
