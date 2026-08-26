import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pickDate, renderWithProviders } from '@/shared/lib/test-utils'
import { Button } from '@/shared/ui'
import type { EmploymentContract } from '@/entities/employment-contract'
import { ExtendContractDialog } from './extend-contract-dialog'

const contract: EmploymentContract = {
  id: 10,
  fullName: 'Иван Иванов',
  pin: null,
  position: 'Специалист',
  district: null,
  number: 'К-1',
  startDate: '2026-04-01',
  endDate: '2026-07-01',
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: 'expired',
  daysLeft: -56,
  extensions: [],
  createdAt: '2026-04-01T00:00:00.000Z',
}

function stubApi(): { url: string; body: Record<string, unknown> }[] {
  const calls: { url: string; body: Record<string, unknown> }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        calls.push({
          url: String(url),
          body: JSON.parse(String(options.body)) as Record<string, unknown>,
        })
      }
      return new Response(JSON.stringify(contract), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

async function open(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Продлить' }))
  return user
}

describe('ExtendContractDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Главное отличие от прежнего порядка: продление не заводит второй контракт
  // и не спрашивает данных человека — он тот же.
  it('should_ask_only_for_the_new_term_and_not_for_the_person', async () => {
    stubApi()
    renderWithProviders(
      <ExtendContractDialog contract={contract} trigger={<Button>Продлить</Button>} />,
    )
    await open()

    expect(screen.getByLabelText('Продлить до')).toBeInTheDocument()
    expect(screen.queryByLabelText('ПИН')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('ФИО')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Район')).not.toBeInTheDocument()
  })

  // Контракт без ПИНа и района — ровно тот случай, в котором прежняя форма не
  // отправлялась: она требовала данные, которых в системе никогда не было.
  it('should_submit_a_contract_that_has_neither_pin_nor_district', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ExtendContractDialog contract={contract} trigger={<Button>Продлить</Button>} />,
    )
    const user = await open()

    await user.click(screen.getByRole('button', { name: '3 мес.' }))
    await user.click(screen.getByRole('button', { name: /^Продлить$/ }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].url).toContain('/contracts/10/extend')
    expect(calls[0].body).toMatchObject({ newEndDate: '2026-10-01' })
  })

  // Пресет считается от следующего дня после текущего конца: продлевают со
  // дня, когда прежний срок истёк, а не с самого дня окончания.
  it('should_count_the_preset_from_the_day_after_the_current_end', async () => {
    stubApi()
    renderWithProviders(
      <ExtendContractDialog contract={contract} trigger={<Button>Продлить</Button>} />,
    )
    const user = await open()

    await user.click(screen.getByRole('button', { name: '6 мес.' }))

    expect(screen.getByLabelText('Продлить до')).toHaveValue('01.01.2027')
  })

  it('should_send_the_supplementary_agreement_number_and_the_note', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ExtendContractDialog contract={contract} trigger={<Button>Продлить</Button>} />,
    )
    const user = await open()

    await user.click(screen.getByRole('button', { name: '3 мес.' }))
    await user.type(
      screen.getByLabelText('Номер дополнительного соглашения'),
      'ДС-1',
    )
    await user.type(screen.getByLabelText('Примечание'), 'по заявлению')
    await user.click(screen.getByRole('button', { name: /^Продлить$/ }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ number: 'ДС-1', note: 'по заявлению' })
  })

  it('should_show_the_history_of_previous_extensions', async () => {
    stubApi()
    renderWithProviders(
      <ExtendContractDialog
        contract={{
          ...contract,
          extensions: [
            {
              id: 1,
              previousEndDate: '2026-07-01',
              newEndDate: '2026-10-01',
              number: 'ДС-1',
              note: null,
              createdAt: '2026-08-26T00:00:00.000Z',
            },
          ],
        }}
        trigger={<Button>Продлить</Button>}
      />,
    )
    await open()

    expect(screen.getByText(/продлевался 1 раз/i)).toBeInTheDocument()
    expect(screen.getByText(/01\.07\.2026 → 01\.10\.2026/)).toBeInTheDocument()
    expect(screen.getByText(/ДС-1/)).toBeInTheDocument()
  })

  // Сокращение срока — это правка контракта. Сервер такой набор отверг бы, и
  // доводить до отказа незачем.
  it('should_refuse_a_new_term_that_is_not_later_than_the_current_end', async () => {
    const calls = stubApi()
    renderWithProviders(
      <ExtendContractDialog contract={contract} trigger={<Button>Продлить</Button>} />,
    )
    const user = await open()

    // Дата выбирается календарём, набрать её нельзя — как и во всех датах
    // проекта.
    await pickDate(user, screen.getByLabelText('Продлить до'), '2026-05-01')

    expect(screen.getByText(/должен быть позже 01\.07\.2026/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Продлить$/ })).toBeDisabled()
    expect(calls).toHaveLength(0)
  })
})
