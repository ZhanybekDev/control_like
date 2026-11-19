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
    { accountId: 1, fullName: 'Асанов Асан', position: 'Сот аткаруучу', pssiName: 'ПССИ Ош', phone: '+996555000111', ackedAt: null, answer: null },
    { accountId: 2, fullName: 'Бекова Бермет', position: 'Сот аткаруучу', pssiName: 'ПССИ Нарын', phone: null, ackedAt: null, answer: null },
    { accountId: 3, fullName: 'Исаев Ислам', position: 'Сот аткаруучу', pssiName: 'ПССИ Талас', phone: null, ackedAt: '2026-11-11T10:00:00Z', answer: null },
  ],
}

const ZOOM_NOTICE = {
  ...NOTICE,
  id: 5,
  kind: 'zoom',
  title: 'Планёрка в Zoom',
  body: '',
  linkUrl: 'https://us06web.zoom.us/j/85012345678',
  positions: [],
  accountIds: [1, 2, 3],
  startsAt: '2026-11-12T04:00:00Z',
  endsAt: '2026-11-12T05:00:00Z',
  zoomReportAt: null as string | null,
  zoomReportError: null as string | null,
  total: 3,
  acked: 0,
  clicked: 1,
}
const zoomPerson = (accountId: number, fullName: string, extra: Record<string, unknown>) => ({
  accountId, fullName, position: 'Улук сот аткаруучу', pssiName: `ПССИ ${accountId}`, phone: null,
  ackedAt: null, answer: null, clickedAt: null, attended: false, ...extra,
})
let zoomDetail = {
  notice: ZOOM_NOTICE,
  recipients: [
    zoomPerson(1, 'Асанов Асан', { clickedAt: '2026-11-12T03:50:00Z' }),
    zoomPerson(2, 'Бекова Бермет', {}),
    zoomPerson(3, 'Исаев Ислам', {}),
  ],
}

const ROSTER_NOTICE = {
  ...NOTICE,
  id: 6,
  title: 'Проверьте список сотрудников',
  positions: ['Улук сот аткаруучу'],
  pssiRoster: true,
  total: 3,
  acked: 2,
  mismatched: 1,
}
const ROSTER_DETAIL = {
  notice: ROSTER_NOTICE,
  recipients: [
    { accountId: 7, fullName: 'Жаныбеков Жаныш', position: 'Улук сот аткаруучу', pssiName: 'ПССИ Ош', phone: null, ackedAt: null, answer: null },
    { accountId: 8, fullName: 'Касымов Касым', position: 'Улук сот аткаруучу', pssiName: 'ПССИ Нарын', phone: null, ackedAt: '2026-11-19T10:00:00Z', answer: 'mismatch' },
    { accountId: 9, fullName: 'Орозова Ороз', position: 'Улук сот аткаруучу', pssiName: 'ПССИ Талас', phone: null, ackedAt: '2026-11-19T10:05:00Z', answer: 'confirmed' },
  ],
}

const CANDIDATES = [
  { accountId: 41, fullName: 'Токтогулов Талант', position: 'Улук сот аткаруучу', pssiName: 'Ош шаардык САКБ' },
]

let zoomConfigured = false

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'PUT' && path.includes('/zoom/credentials'))
    return new Response(JSON.stringify({ configured: true, accountId: 'ACC', clientId: 'CID', lastError: null }))
  if (path.includes('/zoom/status'))
    return new Response(JSON.stringify({ configured: zoomConfigured, accountId: null, clientId: null, lastError: null }))
  if (init?.method === 'POST' && path.includes('/zoom-report')) {
    zoomDetail = {
      notice: { ...ZOOM_NOTICE, zoomReportAt: '2026-11-12T05:20:00Z', acked: 1 },
      recipients: zoomDetail.recipients.map((r) => ({ ...r, attended: r.accountId === 1 })),
    }
    return new Response(JSON.stringify(zoomDetail))
  }
  if (path.includes('/notices/5')) return new Response(JSON.stringify(zoomDetail))
  if (path.includes('/notices/6')) return new Response(JSON.stringify(ROSTER_DETAIL))
  if (init?.method === 'POST') return new Response(JSON.stringify(NOTICE))
  if (path.includes('/notices/candidates')) return new Response(JSON.stringify(CANDIDATES))
  if (path.includes('/config-options')) return new Response(JSON.stringify([]))
  return new Response(JSON.stringify(/notices\/\d+/.test(path) ? DETAIL : [NOTICE, ZOOM_NOTICE, ROSTER_NOTICE]))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  zoomConfigured = false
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

  it('should_create_a_zoom_meeting_notice', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    zoomConfigured = true
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Создать уведомление' }))
    await user.click(screen.getByRole('radio', { name: 'Zoom-встреча' }))
    await user.type(screen.getByLabelText('Заголовок'), 'Планёрка')
    await user.type(
      screen.getByLabelText('Ссылка на встречу Zoom'),
      'https://us06web.zoom.us/j/85012345678?pwd=abc',
    )
    await user.click(screen.getByLabelText('Добавить сотрудника'))
    await user.click(await screen.findByRole('option', { name: /Токтогулов Талант/ }))
    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true),
    )
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!
    expect(JSON.parse(String(init!.body))).toMatchObject({
      kind: 'zoom',
      title: 'Планёрка',
      linkUrl: 'https://us06web.zoom.us/j/85012345678?pwd=abc',
      accountIds: [41],
    })
  })

  it('should_block_a_zoom_notice_until_zoom_is_connected', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Создать уведомление' }))
    await user.click(screen.getByRole('radio', { name: 'Zoom-встреча' }))

    expect(await screen.findByText(/Zoom не подключён/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled()
  })

  // До отчёта Zoom: честно «появится после встречи», перешедшие помечены.
  it('should_show_zoom_report_and_refresh_it_from_zoom', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()
    const user = userEvent.setup()

    expect(await screen.findByText('Зашли 0 из 3')).toBeInTheDocument()
    await user.click(screen.getByText('Планёрка в Zoom'))
    expect(await screen.findByText(/Отчёт Zoom появится после окончания встречи/)).toBeInTheDocument()
    const waiting = screen.getByRole('list', { name: 'Не зашли в Zoom:' })
    expect(within(waiting).getByText('Асанов Асан')).toBeInTheDocument()
    expect(within(waiting).getByText('перешёл по ссылке')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Обновить из Zoom' }))

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Зашли · 1' })).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('tab', { name: 'Зашли · 1' }))
    const joined = await screen.findByRole('list', { name: 'Зашли в Zoom:' })
    expect(within(joined).getByText('Асанов Асан')).toBeInTheDocument()
  })

  // Сверка состава: в форме — кыргызский текст и переключатель сверки.
  it('should_create_a_pssi_roster_check_with_kyrgyz_text', async () => {
    access.rights = new Set(['notices.view', 'notices.manage'])
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Создать уведомление' }))
    await user.type(screen.getByLabelText('Заголовок'), 'Проверьте список')
    await user.type(screen.getByLabelText('Текст'), 'Сверьте состав')
    await user.type(screen.getByLabelText('Заголовок на кыргызском'), 'Тизмени текшериңиз')
    await user.click(screen.getByRole('switch', { name: 'Сверка состава ПССИ' }))
    // Без ссылки для исправлений сверку не отправить.
    expect(screen.getByText('Укажите ссылку, куда присылать исправленный список.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Ссылка'), 'https://wa.me/996551356350')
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
      titleKy: 'Тизмени текшериңиз',
      bodyKy: null,
      pssiRoster: true,
      linkUrl: 'https://wa.me/996551356350',
    })
  })

  // Отчёт сверки: кто не ответил, кто ответил и что именно.
  it('should_show_answers_of_the_pssi_roster_check', async () => {
    renderPage()

    expect(
      await screen.findByText('Ответили 2 из 3 · расхождений: 1'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByText('Проверьте список сотрудников'))
    expect(await screen.findByText('Есть расхождения: 1')).toBeInTheDocument()
    const waiting = screen.getByRole('list', { name: 'Не ответили на сверку:' })
    expect(within(waiting).getByText('Жаныбеков Жаныш')).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('tab', { name: /Ответили · 2/ }))
    const answered = await screen.findByRole('list', { name: 'Ответили на сверку:' })
    expect(within(answered).getByText('Расхождения')).toBeInTheDocument()
    expect(within(answered).getByText('Верно')).toBeInTheDocument()
  })
})
