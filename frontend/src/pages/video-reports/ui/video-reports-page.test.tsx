import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pickOption, renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { VideoReportsPage } from './video-reports-page'

const item = (over: Record<string, unknown> = {}) => ({
  id: '6f9619ff-8b86-d011-b42d-00c04fc964ff',
  workDate: '2026-11-18',
  startedAt: '2026-11-18T05:05:00.000Z',
  caseId: 7,
  caseNumber: 'А-12/2026',
  caseClosedAt: null,
  region: 'Чуйская область',
  locality: 'Аламедин',
  street: 'Ленина 5',
  latitude: 42.8746,
  longitude: 74.5698,
  accuracyM: 12,
  durationMs: 12_000,
  sizeBytes: 1_000_000,
  mediaDeletedAt: null,
  accountId: 3,
  fullName: 'Асанов Бакыт',
  pssiName: 'ПССИ Аламединского района',
  ...over,
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface Seen {
  method: string
  url: URL
  body: unknown
}

function stubApi({
  permissions = [],
  items = [item()],
  total = items.length,
  onDelete = () => new Response(null, { status: 204 }),
}: {
  permissions?: string[]
  items?: unknown[]
  total?: number
  onDelete?: () => Response
} = {}): Seen[] {
  const seen: Seen[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      const url = new URL(String(input), 'http://localhost')
      seen.push({ method, url, body: options?.body ? JSON.parse(String(options.body)) : null })
      const path = decodeURIComponent(url.pathname)
      if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture({ permissions }))
      if (path.endsWith('/config-options')) {
        return jsonResponse([
          { id: 1, category: 'subdivision', value: 'ПССИ Аламединского района', regionId: 3, region: { id: 3, name: 'Чуйская область' } },
          { id: 2, category: 'subdivision', value: 'ПССИ Октябрьского района', regionId: null, region: null },
        ])
      }
      if (path.endsWith('/subdivision-regions')) return jsonResponse([{ id: 3, name: 'Чуйская область' }])
      if (method === 'GET' && path.endsWith('/video-reports')) return jsonResponse({ items, total })
      if (method === 'PATCH' && path.endsWith('/video-cases/7')) {
        return jsonResponse({ id: 7, number: 'А-12/2026', closedAt: '2026-11-18T06:00:00.000Z', closedBy: 'boss' })
      }
      if (method === 'DELETE' && path.endsWith('/media')) return onDelete()
      throw new Error(`Неожиданный запрос ${method} ${path}`)
    }),
  )
  return seen
}

const listCalls = (seen: Seen[]) =>
  seen.filter((call) => call.method === 'GET' && call.url.pathname.endsWith('/video-reports'))

describe('VideoReportsPage', () => {
  beforeEach(() => {
    // 03:00 UTC — 09:00 по Бишкеку, 18 ноября: «сегодня» страницы — день Бишкека.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-18T03:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_show_who_when_where_and_which_case', async () => {
    const seen = stubApi()
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByText('Асанов Бакыт')).toBeInTheDocument()
    expect(screen.getByText('ПССИ Аламединского района')).toBeInTheDocument()
    expect(screen.getByText('18.11.2026, 11:05')).toBeInTheDocument()
    expect(screen.getByText('Дело № А-12/2026')).toBeInTheDocument()
    expect(screen.getByText('Чуйская область, Аламедин, Ленина 5')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Открыть на карте \(±12 м\)/ })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/?mlat=42.8746&mlon=74.5698#map=17/42.8746/74.5698',
    )
    const query = listCalls(seen)[0].url.searchParams
    expect(query.get('day')).toBe('2026-11-18')
    expect(query.get('limit')).toBe('20')
    expect(query.get('offset')).toBe('0')
    expect(query.has('case')).toBe(false)
    expect(query.has('pssi')).toBe(false)
  })

  it('should_offer_no_actions_without_the_permissions', async () => {
    stubApi({ items: [item({ caseClosedAt: '2026-11-18T06:00:00.000Z' })] })
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByText('Дело закрыто')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Закрыть дело' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Открыть дело' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Удалить видео' })).not.toBeInTheDocument()
  })

  it('should_close_a_case_with_the_manage_permission', async () => {
    const seen = stubApi({ permissions: ['videoReports.view', 'videoReports.manage'] })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await user.click(await screen.findByRole('button', { name: 'Закрыть дело' }))

    await waitFor(() => expect(seen.some((call) => call.method === 'PATCH')).toBe(true))
    const patch = seen.find((call) => call.method === 'PATCH')
    expect(patch?.url.pathname).toBe('/api/video-cases/7')
    expect(patch?.body).toEqual({ closed: true })
    // Дело меняет все свои видео — список перечитывается.
    await waitFor(() => expect(listCalls(seen).length).toBeGreaterThan(1))
  })

  it('should_offer_to_reopen_a_closed_case', async () => {
    const seen = stubApi({
      permissions: ['videoReports.manage'],
      items: [item({ caseClosedAt: '2026-11-18T06:00:00.000Z' })],
    })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await user.click(await screen.findByRole('button', { name: 'Открыть дело' }))

    await waitFor(() =>
      expect(seen.find((call) => call.method === 'PATCH')?.body).toEqual({ closed: false }),
    )
  })

  // Удалять можно только видео закрытого дела — так защищено видео по ещё
  // идущему делу.
  it('should_keep_deleting_disabled_while_the_case_is_open', async () => {
    stubApi({ permissions: ['videoReports.delete'] })
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByRole('button', { name: 'Удалить видео' })).toBeDisabled()
    expect(screen.getByText('Удалить видео можно только после закрытия дела.')).toBeInTheDocument()
  })

  it('should_delete_a_closed_cases_video_after_confirmation', async () => {
    const seen = stubApi({
      permissions: ['videoReports.delete'],
      items: [item({ caseClosedAt: '2026-11-18T06:00:00.000Z' })],
    })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await user.click(await screen.findByRole('button', { name: 'Удалить видео' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText(/Запись о выезде — время, адрес, дело и координаты — останется/)).toBeInTheDocument()
    expect(seen.some((call) => call.method === 'DELETE')).toBe(false)

    await user.click(within(confirm).getByRole('button', { name: 'Удалить видео' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    const deletion = seen.find((call) => call.method === 'DELETE')
    expect(deletion?.url.pathname).toBe('/api/video-reports/6f9619ff-8b86-d011-b42d-00c04fc964ff/media')
  })

  it('should_explain_a_refusal_for_a_reopened_case', async () => {
    stubApi({
      permissions: ['videoReports.delete'],
      items: [item({ caseClosedAt: '2026-11-18T06:00:00.000Z' })],
      onDelete: () => jsonResponse({ statusCode: 409, code: 'CASE_OPEN', message: 'Case is open' }, 409),
    })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await user.click(await screen.findByRole('button', { name: 'Удалить видео' }))
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Удалить видео' }))

    expect(
      await within(confirm).findByText('Дело снова открыто — видео открытого дела удалять нельзя.'),
    ).toBeInTheDocument()
  })

  it('should_mark_a_deleted_video_and_drop_its_delete_button', async () => {
    stubApi({
      permissions: ['videoReports.delete'],
      items: [
        item({
          caseClosedAt: '2026-11-18T06:00:00.000Z',
          mediaDeletedAt: '2026-11-20T10:00:00.000Z',
        }),
      ],
    })
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByText('Видео удалено 20.11.2026')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Удалить видео' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Смотреть видео/ })).not.toBeInTheDocument()
  })

  it('should_page_through_the_server_list', async () => {
    const seen = stubApi({ items: [item()], total: 45 })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByText('Стр. 1 из 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Следующая страница' }))

    await waitFor(() =>
      expect(listCalls(seen).at(-1)?.url.searchParams.get('offset')).toBe('20'),
    )
  })

  it('should_filter_by_case_number_and_go_back_to_the_first_page', async () => {
    const seen = stubApi({ items: [item()], total: 45 })
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await user.click(await screen.findByRole('button', { name: 'Следующая страница' }))
    await waitFor(() =>
      expect(listCalls(seen).at(-1)?.url.searchParams.get('offset')).toBe('20'),
    )
    await user.type(screen.getByLabelText('Номер дела'), ' а-12/2026 ')
    await user.click(screen.getByRole('button', { name: 'Найти по номеру дела' }))

    await waitFor(() =>
      expect(listCalls(seen).at(-1)?.url.searchParams.get('case')).toBe('а-12/2026'),
    )
    expect(listCalls(seen).at(-1)?.url.searchParams.get('offset')).toBe('0')
  })

  it('should_filter_by_pssi', async () => {
    const seen = stubApi()
    const user = userEvent.setup()
    renderWithProviders(<VideoReportsPage />)

    await screen.findByText('Асанов Бакыт')
    await pickOption(
      user,
      screen.getByRole('combobox', { name: 'Район (ПССИ)' }),
      'ПССИ Октябрьского района',
    )

    await waitFor(() =>
      expect(listCalls(seen).at(-1)?.url.searchParams.get('pssi')).toBe('ПССИ Октябрьского района'),
    )
  })

  it('should_say_when_nothing_matches', async () => {
    stubApi({ items: [], total: 0 })
    renderWithProviders(<VideoReportsPage />)

    expect(await screen.findByText('Видеоотчётов по этим условиям нет.')).toBeInTheDocument()
  })
})
