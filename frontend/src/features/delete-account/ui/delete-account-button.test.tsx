import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Account } from '@/entities/account'
import { DeleteAccountButton } from './delete-account-button'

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
  isContractor: false,
  role: 'user',
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: '',
  updatedAt: '',
}

describe('DeleteAccountButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Удаление сотрудника гасит его логин — для владельца это то же понижение,
  // просто через другую кнопку. Сервер откажет, поэтому запрос не отправляется
  // вовсе, а `confirm` даже не показывается: спрашивать про то, что всё равно
  // не произойдёт, значит врать интерфейсом.
  it('should_not_delete_the_owner_and_not_even_ask', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const confirmMock = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmMock)

    renderWithProviders(
      <DeleteAccountButton account={{ ...account, isOwner: true }} />,
    )

    await userEvent.click(screen.getByRole('button'))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // Кнопка помечена `aria-disabled`, а НЕ `disabled`: на отключённый элемент
  // браузер не шлёт наведение, и подсказка с причиной до человека бы не дошла.
  it('should_stay_hoverable_so_the_reason_can_be_read', () => {
    renderWithProviders(
      <DeleteAccountButton account={{ ...account, isOwner: true }} />,
    )

    const button = screen.getByRole('button')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toBeDisabled()
    expect(button).toHaveAccessibleName('Удалить нельзя: владелец системы')
  })

  it('should_delete_everyone_else_after_confirmation', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )

    renderWithProviders(<DeleteAccountButton account={account} />)
    await userEvent.click(screen.getByRole('button'))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/accounts/5'),
      expect.objectContaining({ method: 'DELETE' }),
    )
  })
})
