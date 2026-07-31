import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Account, UpcomingBirthday } from '@/entities/account'
import { UpcomingPanel } from './upcoming-panel'

function account(id: number, fullName: string | null): Account {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName: 'ПССИ',
    position: null,
    pin: null,
    birthDate: '1990-06-15',
    telegramUsername: null,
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
  daysUntil: number,
  fullName: string | null = `Иванов ${id}`,
): UpcomingBirthday {
  return {
    account: account(id, fullName),
    monthDay: '08-03',
    birthDate: '1990-08-03',
    turningAge: 34,
    daysUntil,
  }
}

describe('UpcomingPanel', () => {
  it('should_show_empty_state_without_events', () => {
    renderWithProviders(<UpcomingPanel events={[]} onSelectAccount={vi.fn()} />)

    expect(screen.getByText('Ближайших дней рождения нет.')).toBeInTheDocument()
  })

  it('should_say_today_instead_of_in_zero_days', () => {
    renderWithProviders(
      <UpcomingPanel events={[event(1, 0)]} onSelectAccount={vi.fn()} />,
    )

    expect(screen.getByText(/сегодня/)).toBeInTheDocument()
    expect(screen.queryByText(/через 0/)).not.toBeInTheDocument()
  })

  it('should_say_tomorrow_for_one_day', () => {
    renderWithProviders(
      <UpcomingPanel events={[event(1, 1)]} onSelectAccount={vi.fn()} />,
    )

    expect(screen.getByText(/завтра/)).toBeInTheDocument()
  })

  it('should_decline_the_day_noun_correctly', () => {
    renderWithProviders(
      <UpcomingPanel
        events={[event(1, 2), event(2, 5), event(3, 21)]}
        onSelectAccount={vi.fn()}
      />,
    )

    expect(screen.getByText(/через 2 дня/)).toBeInTheDocument()
    expect(screen.getByText(/через 5 дней/)).toBeInTheDocument()
    expect(screen.getByText(/через 21 день/)).toBeInTheDocument()
  })

  it('should_report_the_selected_account_on_click', async () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <UpcomingPanel events={[event(7, 3)]} onSelectAccount={onSelect} />,
    )

    await userEvent.click(screen.getByRole('button'))

    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7 }),
    )
  })

  it('should_fall_back_to_the_login_when_a_person_has_no_full_name', () => {
    renderWithProviders(
      <UpcomingPanel events={[event(9, 3, null)]} onSelectAccount={vi.fn()} />,
    )

    expect(screen.getByText('user9')).toBeInTheDocument()
  })
})
