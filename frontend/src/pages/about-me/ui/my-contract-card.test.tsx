import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { EmploymentContract } from '@/entities/employment-contract'
import { MyContractCard } from './my-contract-card'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const contract = (
  overrides: Partial<EmploymentContract> = {},
): EmploymentContract => ({
  id: 1,
  accountId: 7,
  fullName: 'Иван Иванов',
  pin: '20910200300383',
  position: 'Специалист',
  pssiName: 'Центральный аппарат',
  isAccountActive: true,
  number: null,
  startDate: '2026-06-01',
  endDate: '2026-08-31',
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: 'expiring',
  daysLeft: 14,
  createdAt: '2026-06-01T00:00:00.000Z',
  ...overrides,
})

function stubMyContract(body: EmploymentContract | null) {
  vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(body)))
}

describe('MyContractCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_show_the_period_and_the_days_left', async () => {
    stubMyContract(contract())
    renderWithProviders(<MyContractCard />)

    expect(await screen.findByText('01.06.2026 — 31.08.2026')).toBeInTheDocument()
    expect(screen.getByText('14 дней')).toBeInTheDocument()
  })

  it('should_tell_an_expired_employee_to_go_to_hr', async () => {
    stubMyContract(contract({ status: 'expired', daysLeft: -3, endDate: '2026-08-14' }))
    renderWithProviders(<MyContractCard />)

    expect(await screen.findByText('Просрочен на 3 дня')).toBeInTheDocument()
    expect(screen.getByText('Обратитесь в отдел кадров')).toBeInTheDocument()
  })

  it('should_render_nothing_for_an_employee_without_a_contract', async () => {
    stubMyContract(null)
    const { container } = renderWithProviders(<MyContractCard />)

    // Пустая карточка «контракта нет» ничего не сообщает большинству
    // сотрудников, у которых его и не должно быть.
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
