import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pickDate, pickOption, renderWithProviders } from '@/shared/lib/test-utils'
import { Button } from '@/shared/ui'
import type { EmploymentContract } from '@/entities/employment-contract'
import { ContractFormDialog } from './contract-form-dialog'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const employee = {
  id: 7,
  username: 'ivanov',
  fullName: 'Иван Иванов',
  pssiName: 'Центральный аппарат',
  position: 'Специалист',
  pin: '20910200300383',
  phone: '+996509311322',
  isActive: true,
  isSubscribed: null,
  createdAt: '',
  updatedAt: '',
}

const contract: EmploymentContract = {
  id: 3,
  accountId: 7,
  fullName: 'Иван Иванов',
  pin: '20910200300383',
  position: 'Специалист',
  pssiName: 'Центральный аппарат',
  isAccountActive: true,
  number: 'К-1',
  startDate: '2026-06-01',
  endDate: '2026-08-31',
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: 'expiring',
  daysLeft: 14,
  createdAt: '2026-06-01T00:00:00.000Z',
}

// Массовка нужна не для красоты: строка поиска в поле появляется только на
// длинном списке — на трёх пунктах она была бы лишним элементом управления.
const crowd = Array.from({ length: 11 }, (_, index) => ({
  ...employee,
  id: 100 + index,
  username: `worker${index}`,
  fullName: `Сотрудник Номер ${index}`,
  pin: `1999999999999${index}`,
}))

function stubApi(accounts: unknown[] = [employee, ...crowd]) {
  const calls: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      if (method !== 'GET') {
        calls.push({
          url,
          body: options?.body ? JSON.parse(String(options.body)) : null,
        })
        return jsonResponse(contract)
      }
      if (url.includes('/accounts')) return jsonResponse(accounts)
      return jsonResponse([])
    }),
  )
  return calls
}

describe('ContractFormDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_not_fill_the_end_date_by_itself_when_a_start_date_is_picked', async () => {
    stubApi()
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))

    await pickDate(user, screen.getByLabelText('Действует с'), '2026-06-01')

    // Молчаливая подстановка означала бы сохранённый трёхмесячный срок там, где
    // кадровик оформлял полугодовой.
    expect(screen.getByLabelText('по')).toHaveValue('')
  })

  it('should_fill_three_months_only_when_the_preset_is_pressed', async () => {
    stubApi()
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))
    await pickDate(user, screen.getByLabelText('Действует с'), '2026-06-01')

    await user.click(screen.getByRole('button', { name: '3 мес.' }))

    // Три месяца с 1 июня — по 31 августа, а не по 1 сентября: иначе первый день
    // следующего периода занят и продление упрётся в запрет пересечения.
    expect(screen.getByLabelText('по')).toHaveValue('31.08.2026')
  })

  it('should_refuse_to_submit_when_the_end_date_is_before_the_start_date', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))

    await pickOption(user, screen.getByLabelText('Сотрудник'), /Иван Иванов/)
    await pickDate(user, screen.getByLabelText('Действует с'), '2026-09-01')
    await pickDate(user, screen.getByLabelText('по'), '2026-08-01')

    expect(
      screen.getByText('Дата окончания раньше даты начала контракта.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Оформить$/ })).toBeDisabled()
    expect(calls).toHaveLength(0)
  })

  it('should_send_the_picked_employee_and_period', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))

    await pickOption(user, screen.getByLabelText('Сотрудник'), /Иван Иванов/)
    await pickDate(user, screen.getByLabelText('Действует с'), '2026-09-01')
    await user.click(screen.getByRole('button', { name: '3 мес.' }))
    await user.click(screen.getByRole('button', { name: /Оформить$/ }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({
      accountId: 7,
      startDate: '2026-09-01',
      endDate: '2026-11-30',
    })
  })

  it('should_search_the_employee_list_by_pin', async () => {
    stubApi()
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))
    await user.click(await screen.findByLabelText('Сотрудник'))

    // ПИН лежит в подсказке пункта, и поиск идёт по ней наравне с именем —
    // иначе кадровик, у которого на руках только номер, ищет глазами.
    await user.type(
      screen.getByLabelText('Поиск по ФИО или ПИН'),
      '20910200300383',
    )
    expect(
      screen.getByRole('option', { name: /Иван Иванов/ }),
    ).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Поиск по ФИО или ПИН'))
    await user.type(screen.getByLabelText('Поиск по ФИО или ПИН'), '11111111')

    expect(
      screen.queryByRole('option', { name: /Иван Иванов/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/Сотрудника сначала заводят в разделе/),
    ).toBeInTheDocument()
  })

  it('should_start_an_extension_on_the_day_after_the_previous_contract_ends', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ContractFormDialog
        mode={{ kind: 'extend', contract }}
        trigger={<Button>Продлить</Button>}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Продлить' }))

    // Тот же день был бы пересечением, и сервер отказал бы.
    expect(screen.getByLabelText('Действует с')).toHaveValue('01.09.2026')
    // Сотрудник не выбирается: перевесить срок на другого — это новый контракт.
    expect(screen.queryByLabelText('Сотрудник')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '3 мес.' }))
    await user.click(screen.getByRole('button', { name: /Оформить$/ }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({
      accountId: 7,
      startDate: '2026-09-01',
      endDate: '2026-11-30',
    })
  })

  it('should_prefill_the_existing_values_when_editing', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ContractFormDialog
        mode={{ kind: 'edit', contract }}
        trigger={<Button>Изменить</Button>}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Изменить' }))

    expect(screen.getByLabelText('Действует с')).toHaveValue('01.06.2026')
    expect(screen.getByLabelText('по')).toHaveValue('31.08.2026')
    expect(screen.getByLabelText('Номер договора')).toHaveValue('К-1')

    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].url).toContain('/contracts/3')
  })

  it('should_show_the_server_error_instead_of_closing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') {
          return jsonResponse(
            { message: 'У сотрудника уже есть контракт на этот период' },
            409,
          )
        }
        if (url.includes('/accounts')) return jsonResponse([employee])
        return jsonResponse([])
      }),
    )
    renderWithProviders(
      <ContractFormDialog mode={{ kind: 'create' }} trigger={<Button>Оформить</Button>} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Оформить' }))
    await pickOption(user, screen.getByLabelText('Сотрудник'), /Иван Иванов/)
    await pickDate(user, screen.getByLabelText('Действует с'), '2026-09-01')
    await user.click(screen.getByRole('button', { name: '3 мес.' }))
    await user.click(screen.getByRole('button', { name: /Оформить$/ }))

    expect(
      await screen.findByText(/уже есть контракт на этот период/),
    ).toBeInTheDocument()
  })
})
