import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { ReactElement } from 'react'
import type { EmploymentContract } from '@/entities/employment-contract'
import { ContractsTable } from './contracts-table'


// Договоры сообщают об итоге тостом: без провайдера useToast бросает.
const renderWithToasts = (ui: ReactElement) =>
  renderWithProviders(<ToastProvider>{ui}</ToastProvider>)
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
  fullName: 'Иван Иванов',
  position: 'Специалист',
  district: 'Центральный аппарат',
  number: 'К-1',
  startDate: '2026-06-01',
  endDate: '2026-08-31',
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: 'active',
  daysLeft: 14,
  extensions: [],
  createdAt: '2026-06-01T00:00:00.000Z',
  ...overrides,
})

function stubApi(contracts: EmploymentContract[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url).endsWith('/contracts')
        ? jsonResponse(contracts)
        : jsonResponse([]),
    ),
  )
}

const extendButton = (): HTMLElement =>
  screen.getAllByRole('button', { name: /Продлить/ })[0]

describe('ContractsTable — продление и подсказки', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_open_the_extend_dialog_when_the_contract_is_complete', async () => {
    stubApi([contract()])
    renderWithToasts(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().click(extendButton())

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('should_open_for_an_incomplete_contract_but_block_saving', async () => {
    stubApi([contract({ district: null })])
    renderWithToasts(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().click(extendButton())

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(extendButton()).not.toBeDisabled()
    const submit = screen.getByRole('button', { name: /^Продлить$/ })
    expect(submit).toBeEnabled()
    await userEvent.setup().click(submit)
    expect(await screen.findByText(/Заполните ФИО, должность и район/i)).toBeInTheDocument()
  })

  // Каждая кнопка проверяется своим тестом, а не циклом: подсказки Radix
  // закрываются с задержкой, и наведение на следующую кнопку в том же тесте
  // ловит хвост предыдущей.
  it.each([
    ['Расторгнуть контракт: Иван Иванов', /Расторгнуть договор досрочно/i],
    ['Изменить контракт: Иван Иванов', /Изменить данные договора/i],
    ['Удалить контракт: Иван Иванов', /Удалить договор из реестра/i],
  ])('should_explain_the_%s_button_on_hover', async (label, hint) => {
    stubApi([contract()])
    renderWithToasts(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(screen.getByRole('button', { name: label }))

    expect(await screen.findAllByText(hint)).not.toHaveLength(0)
  })

  it('should_explain_the_extend_button_of_a_complete_contract', async () => {
    stubApi([contract()])
    renderWithToasts(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(extendButton())

    expect(
      await screen.findAllByText(/Продлить срок договора/i),
    ).not.toHaveLength(0)
  })
})
