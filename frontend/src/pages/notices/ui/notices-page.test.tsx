import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import { NoticesPage } from './notices-page'

const access = vi.hoisted(() => ({ rights: new Set<string>(['notices.view']) }))
vi.mock('@/entities/session', () => ({
  useHasPermission: (right: string) => access.rights.has(right),
}))

const NOTICE = {
  id: 3,
  title: 'Прочитать приказ',
  body: 'До пятницы',
  linkUrl: null,
  positions: ['Сот аткаруучу'],
  accountIds: [],
  createdAt: '2026-11-11T00:00:00Z',
  archivedAt: null,
  createdBy: 'admin',
  total: 3,
  acked: 1,
}
const DETAIL = {
  notice: NOTICE,
  recipients: [
    { accountId: 1, fullName: 'Асанов Асан', position: 'Сот аткаруучу', pssiName: 'ПССИ Ош', phone: '+996555000111', ackedAt: null },
    { accountId: 2, fullName: 'Бекова Бермет', position: 'Сот аткаруучу', pssiName: 'ПССИ Нарын', phone: null, ackedAt: null },
    { accountId: 3, fullName: 'Исаев Ислам', position: 'Сот аткаруучу', pssiName: 'ПССИ Талас', phone: null, ackedAt: '2026-11-11T10:00:00Z' },
  ],
}

const CANDIDATES = [
  { accountId: 41, fullName: 'Токтогулов Талант', position: 'Улук сот аткаруучу', pssiName: 'Ош шаардык САКБ' },
]

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'PUT' && path.includes('/zoom/credentials'))
    return new Response(JSON.stringify({ configured: true, accountId: 'ACC', clientId: 'CID', lastError: null }))
  if (path.includes('/zoom/status'))
    return new Response(JSON.stringify({ configured: false, accountId: null, clientId: null, lastError: null }))
  if (init?.method === 'POST') return new Response(JSON.stringify(NOTICE))
  if (path.includes('/notices/candidates')) return new Response(JSON.stringify(CANDIDATES))
  if (path.includes('/config-options')) return new Response(JSON.stringify([]))
  return new Response(JSON.stringify(/notices\/\d+/.test(path) ? DETAIL : [NOTICE]))
})

afterEach(() => {
  vi.unstubAllGlobals()
  access.rights = new Set(['notices.view'])
})

function renderPage() {
  vi.stubGlobal('fetch', fetchMock)
  return renderWithProviders(
    <ToastProvider>
      <NoticesPage />
    </ToastProvider>,
  )
}

describe('NoticesPage', () => {
  it('should_list_notices_with_how_many_are_done', async () => {
    renderPage()

    expect(await screen.findByText('Прочитать приказ')).toBeInTheDocument()
    expect(screen.getByText('Сделали 1 из 3')).toBeInTheDocument()
    // Без `notices.manage` создать нельзя.
    expect(
      screen.queryByRole('button', { name: 'Создать уведомление' }),
    ).not.toBeInTheDocument()
  })

  // Отчёт: сначала те, кто не нажал «Сделал», со списком для копирования.
  it('should_open_who_did_and_who_did_not', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    renderPage()

    fireEvent.click(await screen.findByText('Прочитать приказ'))
    const waiting = await screen.findByRole('list', { name: 'Не нажали «Сделал»:' })
    expect(within(waiting).getByText('Асанов Асан')).toBeInTheDocument()
    expect(within(waiting).getByText('Бекова Бермет')).toBeInTheDocument()
    expect(within(waiting).queryByText('Исаев Ислам')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Скопировать список' }))
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('1. Асанов Асан — Сот аткаруучу, ПССИ Ош, +996555000111'),
    )
  })

  it('should_offer_creation_with_notices_manage', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()

    expect(
      await screen.findByRole('button', { name: 'Создать уведомление' }),
    ).toBeInTheDocument()
  })

  // Поимённо: без должностей, только выбранный сотрудник.
  it('should_send_a_notice_to_a_person_picked_by_name', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Создать уведомление' }))
    await user.type(screen.getByLabelText('Заголовок'), 'Явиться на планёрку')
    await user.type(screen.getByLabelText('Текст'), 'В 10:00')
    await user.click(screen.getByLabelText('Добавить сотрудника'))
    await user.click(await screen.findByRole('option', { name: /Токтогулов Талант/ }))
    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/notices$/),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!
    expect(JSON.parse(String(init!.body))).toMatchObject({
      positions: [],
      accountIds: [41],
    })
  })

  // Ключи Zoom вставляет администратор; секрет уходит только на сервер.
  it('should_save_zoom_keys', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Подключение Zoom' }))
    expect(await screen.findByText('Не подключено')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Account ID'), 'ACC123')
    await user.type(screen.getByLabelText('Client ID'), 'CID123')
    await user.type(screen.getByLabelText('Client Secret'), 'SECRET12345')
    await user.click(screen.getByRole('button', { name: 'Сохранить и проверить' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/zoom/credentials'),
        expect.objectContaining({ method: 'PUT' }),
      ),
    )
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'PUT')!
    expect(JSON.parse(String(init!.body))).toEqual({
      accountId: 'ACC123',
      clientId: 'CID123',
      clientSecret: 'SECRET12345',
    })
    expect(await screen.findByText('Подключено')).toBeInTheDocument()
  })
})
