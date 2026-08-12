import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account, MonthBirthday } from '@/entities/account'
import { MonthPanel } from './month-panel'

function account(id: number, fullName: string | null): Account {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    position: null,
    pin: null,
    birthDate: '1990-07-20',
    telegramUsername: null,
    telegramChatId: null,
    phone: '+996700000000',
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
  }
}

function event(
  id: number,
  day: number,
  daysUntil: number,
  fullName: string | null = `Иванов ${id}`,
): MonthBirthday {
  return {
    account: account(id, fullName),
    monthDay: `07-${String(day).padStart(2, '0')}`,
    birthDate: '1990-07-20',
    turningAge: 36,
    day,
    daysUntil,
  }
}

describe('MonthPanel', () => {
  it('should_show_an_empty_state_for_a_month_without_birthdays', () => {
    renderWithProviders(
      <MonthPanel month={7} events={[]} onSelectAccount={vi.fn()} />,
    )

    expect(
      screen.getByText('В этом месяце дней рождения нет.'),
    ).toBeInTheDocument()
  })

  it('should_show_the_day_in_the_genitive_month_with_the_age', () => {
    renderWithProviders(
      <MonthPanel month={7} events={[event(1, 8, -8)]} onSelectAccount={vi.fn()} />,
    )

    expect(screen.getByText(/8 июля · исполняется 36/)).toBeInTheDocument()
  })

  it('should_say_today_and_tomorrow_rather_than_a_day_count', () => {
    renderWithProviders(
      <MonthPanel
        month={7}
        events={[event(1, 16, 0), event(2, 17, 1)]}
        onSelectAccount={vi.fn()}
      />,
    )

    expect(screen.getByText('сегодня')).toBeInTheDocument()
    expect(screen.getByText('завтра')).toBeInTheDocument()
    expect(screen.queryByText(/через 0/)).not.toBeInTheDocument()
  })

  it('should_decline_the_day_noun_for_upcoming_dates', () => {
    renderWithProviders(
      <MonthPanel
        month={7}
        events={[event(1, 18, 2), event(2, 21, 5), event(3, 31, 21)]}
        onSelectAccount={vi.fn()}
      />,
    )

    expect(screen.getByText('через 2 дня')).toBeInTheDocument()
    expect(screen.getByText('через 5 дней')).toBeInTheDocument()
    expect(screen.getByText('через 21 день')).toBeInTheDocument()
  })

  // Для прошедших чисел относительная подпись бессмысленна, для далёких
  // месяцев — просто шум.
  it('should_stay_silent_for_past_dates_and_distant_months', () => {
    const { container } = renderWithProviders(
      <MonthPanel
        month={7}
        events={[event(1, 8, -8), event(2, 20, 214)]}
        onSelectAccount={vi.fn()}
      />,
    )

    expect(container.textContent).not.toMatch(/через/)
    expect(container.textContent).not.toMatch(/-8|−8/)
  })

  it('should_report_the_selected_account_on_click', async () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <MonthPanel
        month={7}
        events={[event(7, 20, 4)]}
        onSelectAccount={onSelect}
      />,
    )

    await userEvent.click(screen.getByRole('button'))

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }))
  })
})
