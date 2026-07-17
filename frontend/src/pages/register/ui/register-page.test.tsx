import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { RegisterPage } from './register-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('ФИО'), 'Иванов Иван')
  // The field auto-prepends "+996", so the user types only the national part.
  await user.type(screen.getByLabelText(/WhatsApp/i), '509311322')
  await user.type(screen.getByLabelText('Название ПССИ'), 'Маркетинг')
  await user.type(screen.getByLabelText('Должность'), 'SMM')
  await user.type(screen.getByLabelText(/^ПИН$/i), '12345678901234')
  fireEvent.change(screen.getByLabelText('Дата рождения'), {
    target: { value: '1990-06-15' },
  })
  await user.type(screen.getByLabelText(/Instagram/i), 'john.doe')
}

describe('RegisterPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Verification is disabled — the form submits straight to moderation.
  it('submits the request directly and shows the thank-you screen', async () => {
    const fetchMock = vi.fn<
      (url: string, options?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ status: 'received' }, 201))
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<RegisterPage />)
    const user = userEvent.setup()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: /отправить заявку/i }))

    expect(await screen.findByText(/заявка отправлена/i)).toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/submissions$/)
    expect(options?.method).toBe('POST')
    expect(JSON.parse(options?.body as string)).toMatchObject({
      fullName: 'Иванов Иван',
      instagramUsername: 'john.doe',
      whatsapp: '+996509311322',
      pssiName: 'Маркетинг',
      position: 'SMM',
      pin: '12345678901234',
      birthDate: '1990-06-15',
    })
  })

  it('keeps the submit button disabled until the form is valid', async () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithProviders(<RegisterPage />)
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('ФИО'), 'Иванов Иван')
    await user.type(screen.getByLabelText(/WhatsApp/i), '123')
    await user.type(screen.getByLabelText('Название ПССИ'), 'Маркетинг')
    await user.type(screen.getByLabelText('Должность'), 'SMM')
    await user.type(screen.getByLabelText(/^ПИН$/i), '12345678901234')
    fireEvent.change(screen.getByLabelText('Дата рождения'), {
      target: { value: '1990-06-15' },
    })
    await user.type(screen.getByLabelText(/Instagram/i), 'john')

    expect(
      screen.getByRole('button', { name: /отправить заявку/i }),
    ).toBeDisabled()
    expect(screen.getByText(/\+996 XXX XXX XXX/i)).toBeInTheDocument()
  })
})
