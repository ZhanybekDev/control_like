import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Mailing } from '@/entities/mailing'
import { MailingsPage } from './mailings-page'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const mailing = (over: Partial<Mailing> = {}): Mailing => ({
  id: 1,
  title: 'Собрание',
  body: 'Завтра в 10:00 собрание',
  audienceKind: 'all',
  roleCodes: [],
  subdivisions: [],
  status: 'draft',
  scheduledAt: null,
  sentAt: null,
  audienceCount: 0,
  reachableCount: 0,
  sentCount: 0,
  failedCount: 0,
  createdAt: '2026-08-27T06:00:00.000Z',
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

function stubApi(rows: Mailing[], onSend?: (url: string) => void) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const path = String(url)
      if (options?.method === 'POST') {
        onSend?.(path)
        return jsonResponse(mailing({ status: 'sent' }))
      }
      if (path.includes('auth/me')) return jsonResponse(ME)
      if (path.includes('mailings/custom')) return jsonResponse(rows)
      if (path.includes('roles'))
        return jsonResponse([
          { id: 1, code: 'hr', name: 'Кадровик', permissions: [], memberCount: 1 },
        ])
      return jsonResponse([])
    }),
  )
}

describe('MailingsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('показывает рассылку и её статус', async () => {
    stubApi([mailing()])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText('Собрание')).toBeInTheDocument()
    expect(screen.getByText('Черновик')).toBeInTheDocument()
  })

  /**
   * Три числа, а не одно.
   *
   * «Письмо ушло», «человеку некуда написать» и «Telegram не принял» — разные
   * беды с разным лечением. Свести их в «отправлено N» значит заставить
   * администратора гадать, куда делись остальные.
   */
  it('разводит «нет чата с ботом» и «не доставлено»', async () => {
    stubApi([
      mailing({
        status: 'sent',
        audienceCount: 10,
        reachableCount: 8,
        sentCount: 7,
        failedCount: 1,
      }),
    ])
    renderWithProviders(<MailingsPage />)

    const line = await screen.findByText(/отправлено 7 из 10/)
    expect(line).toHaveTextContent('без чата с ботом: 2')
    expect(line).toHaveTextContent('не доставлено: 1')
  })

  it('пустую аудиторию называет прямо', async () => {
    stubApi([mailing({ status: 'sent', audienceCount: 0 })])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText(/Получателей не нашлось/)).toBeInTheDocument()
  })

  // Отправленная рассылка — история: ни изменить, ни отправить повторно.
  it('у отправленной нет кнопок действий', async () => {
    stubApi([mailing({ status: 'sent' })])
    renderWithProviders(<MailingsPage />)

    await screen.findByText('Собрание')
    expect(
      screen.queryByRole('button', { name: /Отправить сейчас/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Удалить' }),
    ).not.toBeInTheDocument()
  })

  it('отменить можно только запланированную', async () => {
    stubApi([mailing({ status: 'draft' })])
    renderWithProviders(<MailingsPage />)

    await screen.findByText('Собрание')
    expect(
      screen.queryByRole('button', { name: 'Отменить' }),
    ).not.toBeInTheDocument()
  })

  it('«Отправить сейчас» бьёт в свой маршрут', async () => {
    const calls: string[] = []
    stubApi([mailing()], (path) => calls.push(path))
    renderWithProviders(<MailingsPage />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /Отправить сейчас/ }),
    )

    await waitFor(() => expect(calls).toContain('/api/mailings/custom/1/send'))
  })

  // Администратор выбирал «Кадровик», а не `hr`: код роли читался бы как чужой
  // технический мусор.
  it('аудиторию показывает названиями ролей, а не кодами', async () => {
    stubApi([
      mailing({ audienceKind: 'filtered', roleCodes: ['hr'], subdivisions: [] }),
    ])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText('Кадровик')).toBeInTheDocument()
    expect(screen.queryByText('hr')).not.toBeInTheDocument()
  })

  // Текст рассылки человек писал руками, и восстановить его неоткуда.
  it('удаление спрашивает подтверждение', async () => {
    const calls: string[] = []
    stubApi([mailing()], (path) => calls.push(path))
    renderWithProviders(<MailingsPage />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Удалить' }))

    expect(calls).toEqual([])
    expect(
      screen.getByRole('button', { name: 'Точно удалить' }),
    ).toBeInTheDocument()
  })

  it('без единой рассылки объясняет, что список пуст', async () => {
    stubApi([])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText(/Пока ни одной рассылки/)).toBeInTheDocument()
  })
})
