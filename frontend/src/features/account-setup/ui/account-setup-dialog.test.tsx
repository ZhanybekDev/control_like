import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AccountSetupDialog } from './account-setup-dialog'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// `me` описывает состояние сессии, ради которого диалог и показывается.
function stubSession(me: {
  mustSetPin: boolean
  mustChangePassword: boolean
  missingProfile?: string[]
}) {
  const posted: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
        return new Response(null, { status: 204 })
      }
      return json({
        id: 1,
        username: 'ivan',
        role: 'user',
        missingProfile: [],
        ...me,
      })
    }),
  )
  return posted
}

describe('AccountSetupDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_stay_closed_for_a_fully_set_up_user', async () => {
    stubSession({ mustSetPin: false, mustChangePassword: false })
    renderWithProviders(<AccountSetupDialog />)

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('should_ask_for_a_pin_and_a_password_after_a_phone_sign_in', async () => {
    stubSession({ mustSetPin: true, mustChangePassword: true })
    renderWithProviders(<AccountSetupDialog />)

    expect(await screen.findByLabelText('ПИН (14 цифр)')).toBeInTheDocument()
    expect(screen.getByLabelText('Новый пароль')).toBeInTheDocument()
  })

  it('should_send_both_the_pin_and_the_password', async () => {
    const posted = stubSession({ mustSetPin: true, mustChangePassword: true })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(await screen.findByLabelText('ПИН (14 цифр)'), '12345678901234')
    await userEvent.type(screen.getByLabelText('Новый пароль'), 'secret1')
    await userEvent.type(screen.getByLabelText('Повторите пароль'), 'secret1')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes('/auth/setup'))
      expect(setup?.body).toEqual({
        pin: '12345678901234',
        newPassword: 'secret1',
      })
    })
  })

  // Пробелы люди набирают сами — на сервер ПИН должен уйти цифрами.
  it('should_strip_spaces_from_the_typed_pin', async () => {
    const posted = stubSession({ mustSetPin: true, mustChangePassword: false })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(
      await screen.findByLabelText('ПИН (14 цифр)'),
      '1234 5678 9012 34',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes('/auth/setup'))
      expect(setup?.body).toEqual({ pin: '12345678901234' })
    })
  })

  it('should_refuse_a_pin_that_is_not_14_digits', async () => {
    stubSession({ mustSetPin: true, mustChangePassword: false })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(await screen.findByLabelText('ПИН (14 цифр)'), '123')

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    expect(screen.getByText('ПИН — это ровно 14 цифр.')).toBeInTheDocument()
  })

  // Единственное, чего у сотрудников реально нет в базе, — Telegram (39 из 40),
  // и без него напоминания бота до человека не доходят.
  it('should_ask_for_a_telegram_handle_when_the_account_has_none', async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['telegramUsername'],
    })
    renderWithProviders(<AccountSetupDialog />)

    expect(await screen.findByLabelText('Telegram')).toBeInTheDocument()
  })

  it('should_send_the_telegram_handle_without_the_at_sign', async () => {
    const posted = stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['telegramUsername'],
    })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(await screen.findByLabelText('Telegram'), '@Ivan_KG')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes('/auth/setup'))
      expect(setup?.body).toEqual({ telegramUsername: 'Ivan_KG' })
    })
  })

  // Диалог закрыть нельзя, поэтому обязательный Telegram запер бы в приложении
  // того, у кого его нет: ни заполнить, ни выйти.
  it('should_let_the_user_postpone_telegram_without_calling_the_server', async () => {
    const posted = stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['telegramUsername'],
    })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.click(
      await screen.findByRole('button', { name: 'Заполню позже' }),
    )

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(posted.some((call) => call.url.includes('/auth/setup'))).toBe(false)
  })

  // Отложенный Telegram не должен утаскивать за собой ПИН и пароль.
  it('should_still_save_the_pin_when_telegram_is_left_empty', async () => {
    const posted = stubSession({
      mustSetPin: true,
      mustChangePassword: false,
      missingProfile: ['telegramUsername'],
    })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(
      await screen.findByLabelText('ПИН (14 цифр)'),
      '12345678901234',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes('/auth/setup'))
      expect(setup?.body).toEqual({ pin: '12345678901234' })
    })
  })

  // Если сохранение упало, поле Telegram не должно исчезнуть на второй попытке.
  it('should_keep_the_telegram_field_when_saving_fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          return json({ message: 'Этот ПИН уже занят' }, 409)
        }
        return json({
          id: 1,
          username: 'ivan',
          role: 'user',
          mustSetPin: true,
          mustChangePassword: false,
          missingProfile: ['telegramUsername'],
        })
      }),
    )
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(
      await screen.findByLabelText('ПИН (14 цифр)'),
      '12345678901234',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(await screen.findByText(/уже занят/)).toBeInTheDocument()
    expect(screen.getByLabelText('Telegram')).toBeInTheDocument()
  })

  // Спрашиваются ровно пустые поля — ни больше, ни меньше.
  it('should_ask_for_every_empty_profile_field_and_nothing_else', async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['fullName', 'birthDate'],
    })
    renderWithProviders(<AccountSetupDialog />)

    expect(await screen.findByLabelText('ФИО')).toBeInTheDocument()
    expect(screen.getByLabelText('Дата рождения')).toBeInTheDocument()
    expect(screen.queryByLabelText('Должность')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Telegram')).not.toBeInTheDocument()
  })

  it('should_send_only_the_fields_the_user_actually_filled', async () => {
    const posted = stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['fullName', 'position'],
    })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(await screen.findByLabelText('ФИО'), 'Иванов Иван')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes('/auth/setup'))
      expect(setup?.body).toEqual({ fullName: 'Иванов Иван' })
    })
  })

  it('should_refuse_a_telegram_handle_shorter_than_five_characters', async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ['telegramUsername'],
    })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(await screen.findByLabelText('Telegram'), 'ivan')

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  it('should_refuse_mismatched_passwords', async () => {
    stubSession({ mustSetPin: false, mustChangePassword: true })
    renderWithProviders(<AccountSetupDialog />)

    await userEvent.type(
      await screen.findByLabelText('Новый пароль'),
      'secret1',
    )
    await userEvent.type(screen.getByLabelText('Повторите пароль'), 'secret2')

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    expect(screen.getByText('Пароли не совпадают.')).toBeInTheDocument()
  })

  // Тот, у кого ПИН уже есть, а пароль ещё временный, видит только пароль.
  it('should_ask_only_for_a_password_when_the_pin_exists', async () => {
    stubSession({ mustSetPin: false, mustChangePassword: true })
    renderWithProviders(<AccountSetupDialog />)

    expect(await screen.findByLabelText('Новый пароль')).toBeInTheDocument()
    expect(screen.queryByLabelText('ПИН (14 цифр)')).not.toBeInTheDocument()
  })
})
