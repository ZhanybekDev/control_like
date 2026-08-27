import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { MailingTemplate } from '@/entities/mailing'
import { SystemTextsTab } from './system-texts-tab'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const template = (over: Partial<MailingTemplate> = {}): MailingTemplate => ({
  code: 'mail.checkin',
  mailing: 'mail.checkin',
  name: 'Напоминание отметить приход',
  hint: 'Уходит утром тем, кто ещё не отметился.',
  body: 'Доброе утро. Отметьте приход в приложении — это два тапа.',
  defaultBody: 'Доброе утро. Отметьте приход в приложении — это два тапа.',
  custom: false,
  placeholders: [],
  ...over,
})

const ME = {
  id: 1,
  username: 'admin',
  role: 'admin',
  roleName: 'Администратор',
  permissions: ['mailings.view', 'mailings.manage'],
  isSuperuser: false,
  mustChangePassword: false,
}

function stubApi(
  rows: MailingTemplate[],
  onWrite?: (method: string, path: string, body: unknown) => void,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const path = String(url)
      const method = options?.method ?? 'GET'
      if (method !== 'GET') {
        onWrite?.(
          method,
          path,
          options?.body ? JSON.parse(String(options.body)) : null,
        )
        return jsonResponse(rows[0])
      }
      if (path.includes('auth/me')) return jsonResponse(ME)
      return jsonResponse(rows)
    }),
  )
}

describe('SystemTextsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('показывает текст письма и пояснение', async () => {
    stubApi([template()])
    renderWithProviders(<SystemTextsTab />)

    expect(
      await screen.findByLabelText('Текст: Напоминание отметить приход'),
    ).toHaveValue('Доброе утро. Отметьте приход в приложении — это два тапа.')
    expect(
      screen.getByText(/Уходит утром тем, кто ещё не отметился/),
    ).toBeInTheDocument()
  })

  // Без списка подстановок администратор не знает, что вообще можно вставить, и
  // напишет имя переменной наугад.
  it('перечисляет подстановки и помечает обязательные', async () => {
    stubApi([
      template({
        code: 'mail.likes',
        name: 'Напоминание поставить лайк',
        body: '{обращение}Загляните под пост\n{ссылка}',
        defaultBody: '{обращение}Загляните под пост\n{ссылка}',
        placeholders: [
          { token: 'обращение', hint: 'Готовое приветствие.', required: false },
          { token: 'ссылка', hint: 'Ссылка на пост.', required: true },
        ],
      }),
    ])
    renderWithProviders(<SystemTextsTab />)

    expect(await screen.findByText('{ссылка}')).toBeInTheDocument()
    expect(screen.getByText('{обращение}')).toBeInTheDocument()
    expect(screen.getByText(/обязательна/)).toBeInTheDocument()
  })

  it('сохраняет переписанный текст', async () => {
    const writes: { method: string; path: string; body: unknown }[] = []
    stubApi([template()], (method, path, body) =>
      writes.push({ method, path, body }),
    )
    renderWithProviders(<SystemTextsTab />)
    const user = userEvent.setup()

    // Поле заблокировано, пока не доехала сессия с правом `mailings.manage`.
    // Появившаяся кнопка — признак, что право уже известно.
    const save = await screen.findByRole('button', { name: 'Сохранить' })
    const field = screen.getByLabelText('Текст: Напоминание отметить приход')
    await user.clear(field)
    await user.type(field, 'Отметьтесь, пожалуйста.')
    await user.click(save)

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('PUT')
    expect(writes[0].path).toContain('/mailings/templates/mail.checkin')
    expect(writes[0].body).toEqual({ body: 'Отметьтесь, пожалуйста.' })
  })

  it('нетронутый текст сохранить нечем', async () => {
    stubApi([template()])
    renderWithProviders(<SystemTextsTab />)

    expect(
      await screen.findByRole('button', { name: 'Сохранить' }),
    ).toBeDisabled()
  })

  // Возврат к исходному предлагается только там, где есть что возвращать.
  it('«Вернуть исходный» есть только у переписанного текста', async () => {
    stubApi([template({ custom: false })])
    const { unmount } = renderWithProviders(<SystemTextsTab />)

    await screen.findByLabelText('Текст: Напоминание отметить приход')
    expect(
      screen.queryByRole('button', { name: /Вернуть исходный/ }),
    ).not.toBeInTheDocument()
    unmount()

    stubApi([template({ custom: true, body: 'Свой текст' })])
    renderWithProviders(<SystemTextsTab />)

    expect(
      await screen.findByRole('button', { name: /Вернуть исходный/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Изменён')).toBeInTheDocument()
  })

  it('сброс бьёт в свой маршрут', async () => {
    const writes: { method: string; path: string; body: unknown }[] = []
    stubApi([template({ custom: true, body: 'Свой текст' })], (m, p, b) =>
      writes.push({ method: m, path: p, body: b }),
    )
    renderWithProviders(<SystemTextsTab />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /Вернуть исходный/ }),
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('DELETE')
    expect(writes[0].path).toContain('/mailings/templates/mail.checkin')
  })

  it('отказ сервера показывается, а не проглатывается', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) =>
        options?.method === 'PUT'
          ? new Response(
              JSON.stringify({ message: 'Без {ссылка} письмо теряет смысл' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          : jsonResponse(
              String(url).includes('auth/me') ? ME : [template()],
            ),
      ),
    )
    renderWithProviders(<SystemTextsTab />)
    const user = userEvent.setup()

    const save = await screen.findByRole('button', { name: 'Сохранить' })
    await user.type(
      screen.getByLabelText('Текст: Напоминание отметить приход'),
      ' и ещё раз',
    )
    await user.click(save)

    expect(
      await screen.findByText(/Без \{ссылка\} письмо теряет смысл/),
    ).toBeInTheDocument()
  })
})
