import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'

// The form's data hooks are mocked so the test drives the UI flow (form →
// Telegram-confirm step) without a network layer.
const createMutate = vi.fn()
let statusData: { status: string } | undefined

vi.mock('@/entities/submission', () => ({
  useCreateSubmission: () => ({
    mutate: createMutate,
    isPending: false,
    error: null,
  }),
  useRequestCode: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useVerifyCode: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useSubmissionStatus: () => ({ data: statusData }),
}))

// The option-list dropdown is exercised in its own test; here it is a plain
// select so the flow test can pick values without a network round-trip.
vi.mock('@/entities/config-option', () => ({
  ConfigOptionSelect: ({
    id,
    value,
    onChange,
  }: {
    id?: string
    value: string
    onChange: (value: string) => void
  }) => (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">—</option>
      <option value="Центральный аппарат">Центральный аппарат</option>
      <option value="IT специалист">IT специалист</option>
    </select>
  ),
}))

import { SubmitAccountForm } from './submit-account-form'

async function fillValidForm() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('ФИО'), 'Иван Иванов')
  await user.type(screen.getByLabelText('WhatsApp'), '+996509311322')
  await user.selectOptions(
    screen.getByLabelText('Название ПССИ'),
    'Центральный аппарат',
  )
  await user.selectOptions(screen.getByLabelText('Должность'), 'IT специалист')
  await user.type(screen.getByLabelText('ПИН'), '20910200300383')
  fireEvent.change(screen.getByLabelText('Дата рождения'), {
    target: { value: '2003-10-09' },
  })
  await user.type(screen.getByLabelText('Instagram'), 'zhkanybekuulu')
}

describe('SubmitAccountForm', () => {
  afterEach(() => {
    createMutate.mockReset()
    statusData = undefined
    localStorage.clear()
  })

  it('should_not_render_a_telegram_field', () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />)

    expect(screen.queryByLabelText('Telegram')).toBeNull()
    // The remaining identifier fields are still present.
    expect(screen.getByLabelText('Instagram')).toBeInTheDocument()
  })

  it('should_hand_off_to_the_telegram_step_and_confirm_on_pending', async () => {
    const onSuccess = vi.fn()
    // The submit mutation resolves with a deep link (as the backend would).
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({
        token: 'tok123',
        telegramLink: 'https://t.me/control_like_bot?start=tok123',
      })
    })
    // The handshake is already complete when the poll first reads it.
    statusData = { status: 'pending' }

    renderWithProviders(<SubmitAccountForm onSuccess={onSuccess} />)
    await fillValidForm()
    await userEvent.click(
      screen.getByRole('button', { name: /Отправить заявку/ }),
    )

    // The Telegram-confirm step renders the deep link…
    const link = await screen.findByRole('link', { name: /Открыть Telegram/ })
    expect(link).toHaveAttribute(
      'href',
      'https://t.me/control_like_bot?start=tok123',
    )
    // …and advances to the success screen once the status is `pending`.
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })
})
