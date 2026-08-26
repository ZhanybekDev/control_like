import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { EmploymentContract } from '@/entities/employment-contract'
import { ContractsTable } from './contracts-table'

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
  pin: '20910200300383',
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
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().click(extendButton())

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  // Строки из кадрового списка пришли без ПИНа и района. Продление — момент,
  // когда эти дыры закрывают, а не заводят ещё одну неполную запись.
  it('should_block_extending_a_contract_with_missing_fields', async () => {
    stubApi([contract({ pin: null, district: null })])
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().click(extendButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // Кнопка помечена aria-disabled, а не disabled: браузер не шлёт события
  // наведения на отключённый элемент, и подсказка — единственное, что объясняет
  // причину, — до человека бы не дошла.
  it('should_stay_hoverable_so_the_reason_can_be_read', async () => {
    stubApi([contract({ pin: null, district: null })])
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    expect(extendButton()).toHaveAttribute('aria-disabled', 'true')
    expect(extendButton()).not.toBeDisabled()
  })

  it('should_name_the_missing_fields_and_point_at_the_pencil', async () => {
    stubApi([contract({ pin: null, district: null })])
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(extendButton())

    // findAllByText, а не findByText: Radix рисует подсказку дважды — видимую
    // и скрытую копию для скринридера.
    expect(
      await screen.findAllByText(
        /Сначала заполните ПИН, район — нажмите карандаш/i,
      ),
    ).not.toHaveLength(0)
  })

  it('should_list_only_the_fields_that_are_actually_missing', async () => {
    stubApi([contract({ district: null })])
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(extendButton())

    expect(
      await screen.findAllByText(/Сначала заполните район —/i),
    ).not.toHaveLength(0)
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
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(screen.getByRole('button', { name: label }))

    expect(await screen.findAllByText(hint)).not.toHaveLength(0)
  })

  it('should_explain_the_extend_button_of_a_complete_contract', async () => {
    stubApi([contract()])
    renderWithProviders(<ContractsTable />)
    await waitFor(() => expect(extendButton()).toBeInTheDocument())

    await userEvent.setup().hover(extendButton())

    expect(
      await screen.findAllByText(/Продлить срок договора/i),
    ).not.toHaveLength(0)
  })
})
