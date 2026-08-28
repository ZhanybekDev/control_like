import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { MailingScheduleRow } from '@/entities/mailing'
import { ScheduleTab } from './schedule-tab'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const row = (over: Partial<MailingScheduleRow> = {}): MailingScheduleRow => ({
  mailing: 'mail.fund',
  name: 'Сбор на подарок',
  hint: 'Напоминание сдать взнос.',
  sendAt: '09:30',
  defaultTime: '09:30',
  custom: false,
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
  rows: MailingScheduleRow[],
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

describe('ScheduleTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('показывает рассылку и её время', async () => {
    stubApi([row()])
    renderWithProviders(<ScheduleTab />)

    expect(
      await screen.findByLabelText('Время отправки: Сбор на подарок'),
    ).toHaveTextContent('09:30')
  })

  /**
   * У напоминаний о приходе и завершении дня время своё в каждом подразделении
   * и живёт в «Графиках смен». Не сказать об этом — значит отправить человека
   * искать настройку, которой здесь нет.
   */
  it('говорит, где искать время напоминаний о приходе', async () => {
    stubApi([row()])
    renderWithProviders(<ScheduleTab />)

    expect(await screen.findByText(/Графики смен/)).toBeInTheDocument()
  })

  it('сохраняет новое время', async () => {
    const writes: { method: string; path: string; body: unknown }[] = []
    stubApi([row()], (method, path, body) => writes.push({ method, path, body }))
    renderWithProviders(<ScheduleTab />)
    const user = userEvent.setup()

    // Кнопки появляются, когда доедет сессия с правом `mailings.manage`.
    await screen.findByRole('button', { name: 'Сохранить' })
    await user.click(screen.getByLabelText('Время отправки: Сбор на подарок'))
    const hours = await screen.findAllByRole('button', { name: '11' })
    await user.click(hours[0])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('PUT')
    expect(writes[0].path).toContain('/mailings/schedules/mail.fund')
    expect(writes[0].body).toEqual({ sendAt: '11:30' })
  })

  it('нетронутое время сохранить нечем', async () => {
    stubApi([row()])
    renderWithProviders(<ScheduleTab />)

    expect(
      await screen.findByRole('button', { name: 'Сохранить' }),
    ).toBeDisabled()
  })

  it('«Вернуть исходное» есть только у изменённого', async () => {
    stubApi([row({ custom: false })])
    const { unmount } = renderWithProviders(<ScheduleTab />)

    await screen.findByRole('button', { name: 'Сохранить' })
    expect(
      screen.queryByRole('button', { name: /Вернуть исходное/ }),
    ).not.toBeInTheDocument()
    unmount()

    stubApi([row({ custom: true, sendAt: '18:00' })])
    renderWithProviders(<ScheduleTab />)

    expect(
      await screen.findByRole('button', { name: /Вернуть исходное/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Изменено')).toBeInTheDocument()
  })

  it('сброс бьёт в свой маршрут', async () => {
    const writes: { method: string; path: string }[] = []
    stubApi([row({ custom: true, sendAt: '18:00' })], (method, path) =>
      writes.push({ method, path }),
    )
    renderWithProviders(<ScheduleTab />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /Вернуть исходное/ }),
    )

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('DELETE')
    expect(writes[0].path).toContain('/mailings/schedules/mail.fund')
  })

  it('отказ сервера показывается, а не проглатывается', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) =>
        options?.method === 'PUT'
          ? new Response(
              JSON.stringify({ message: 'Время отправки указывается как ЧЧ:ММ' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          : jsonResponse(String(url).includes('auth/me') ? ME : [row()]),
      ),
    )
    renderWithProviders(<ScheduleTab />)
    const user = userEvent.setup()

    await screen.findByRole('button', { name: 'Сохранить' })
    await user.click(screen.getByLabelText('Время отправки: Сбор на подарок'))
    const hours = await screen.findAllByRole('button', { name: '11' })
    await user.click(hours[0])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(
      await screen.findByText(/Время отправки указывается как ЧЧ:ММ/),
    ).toBeInTheDocument()
  })
})
