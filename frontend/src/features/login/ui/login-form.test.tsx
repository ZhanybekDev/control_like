import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { LoginForm } from './login-form'

const SESSION = {
  id: 1,
  username: 'ivan',
  role: 'user',
  mustChangePassword: true,
  mustSetPin: true,
  missingProfile: ['telegramUsername'],
}

const BY_PHONE = /У меня нет ПИН/

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('LoginForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_label_the_identifier_field_as_pin', () => {
    renderWithProviders(<LoginForm />)

    expect(screen.getByLabelText('ПИН')).toBeInTheDocument()
  })

  it('should_submit_the_typed_value_under_the_username_field', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
        }
        return json(SESSION)
      }),
    )
    renderWithProviders(<LoginForm />)

    await userEvent.type(screen.getByLabelText('ПИН'), '12345678901234')
    await userEvent.type(screen.getByLabelText('Пароль'), '123456')
    await userEvent.click(screen.getByRole('button', { name: /Войти/ }))

    // The wire field stays `username` — the backend decides PIN-vs-username.
    await waitFor(() =>
      expect(posted[0]).toEqual({
        username: '12345678901234',
        password: '123456',
      }),
    )
  })

  it('should_swap_the_field_to_a_whatsapp_number', async () => {
    renderWithProviders(<LoginForm />)

    await userEvent.click(screen.getByLabelText(BY_PHONE))

    expect(screen.getByLabelText('Номер WhatsApp')).toBeInTheDocument()
    expect(screen.queryByLabelText('ПИН')).not.toBeInTheDocument()
  })

  // Маска работает при вводе, а не только на отправке: люди набирают и
  // «0509311322», и «996509311322».
  it('should_format_the_number_as_it_is_typed', async () => {
    renderWithProviders(<LoginForm />)

    await userEvent.click(screen.getByLabelText(BY_PHONE))
    const field = screen.getByLabelText('Номер WhatsApp')
    await userEvent.type(field, '0509311322')

    expect(field).toHaveValue('+996 509 311 322')
  })

  it('should_submit_the_number_as_the_username', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
        }
        return json(SESSION)
      }),
    )
    renderWithProviders(<LoginForm />)

    await userEvent.click(screen.getByLabelText(BY_PHONE))
    await userEvent.type(screen.getByLabelText('Номер WhatsApp'), '509311322')
    await userEvent.type(screen.getByLabelText('Пароль'), '123456')
    await userEvent.click(screen.getByRole('button', { name: /Войти/ }))

    await waitFor(() =>
      expect(posted[0]).toEqual({
        username: '+996 509 311 322',
        password: '123456',
      }),
    )
  })

  // Неполный номер — гарантированный 401, который ничего не объясняет.
  it('should_not_submit_an_incomplete_number', async () => {
    renderWithProviders(<LoginForm />)

    await userEvent.click(screen.getByLabelText(BY_PHONE))
    await userEvent.type(screen.getByLabelText('Номер WhatsApp'), '509')
    await userEvent.type(screen.getByLabelText('Пароль'), '123456')

    expect(screen.getByRole('button', { name: /Войти/ })).toBeDisabled()
  })

  // Переключение галочки не должно переносить набранное между полями.
  it('should_keep_the_pin_and_the_number_apart', async () => {
    renderWithProviders(<LoginForm />)

    await userEvent.type(screen.getByLabelText('ПИН'), '12345678901234')
    await userEvent.click(screen.getByLabelText(BY_PHONE))
    expect(screen.getByLabelText('Номер WhatsApp')).toHaveValue('')

    await userEvent.click(screen.getByLabelText(BY_PHONE))
    expect(screen.getByLabelText('ПИН')).toHaveValue('12345678901234')
  })
})
