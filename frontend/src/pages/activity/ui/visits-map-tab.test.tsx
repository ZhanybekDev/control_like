import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { retryableImport, type RetryableImport } from '@/shared/lib'
import { pickDate, pickOption, renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import type { VisitsMapProps } from '@/widgets/video-visits-map'
import type { VisitsMapModule } from '../lib/visits-map-module'
import { VisitsMapTab } from './visits-map-tab'

// Leaflet в jsdom не живёт (контейнер нулевого размера) — карту проверяет
// e2e. Здесь ленивый виджет подменён: тест видит, что ему передали, и сам
// вызывает его колбэки, как если бы человек нажал на область или точку.
const mapProps: { current: VisitsMapProps | null } = { current: null }

// Обычная функция, а не компонент по имени: она записывает пропсы наружу.
const fakeVisitsMap = (props: VisitsMapProps) => {
  mapProps.current = props
  return <div data-testid="visits-map">{props.items.length}</div>
}

const FAKE_MODULE: VisitsMapModule = {
  VisitsMap: fakeVisitsMap,
  MAPPED_REGIONS: new Set(['Бишкек', 'Чуйская область', 'Ошская область']),
}

// Загрузчик чанка — настоящий `retryableImport`, свежий в каждом тесте, над
// подменённой загрузкой: так тест может уронить первую загрузку чанка, и
// кэш удачной загрузки не переходит из теста в тест.
const chunk = vi.hoisted(() => ({
  load: null as null | (() => Promise<VisitsMapModule>),
  module: null as null | RetryableImport<VisitsMapModule>,
}))

function chunkModule(): RetryableImport<VisitsMapModule> {
  if (chunk.module === null) throw new Error('chunk loader is not set up')
  return chunk.module
}

vi.mock('../lib/visits-map-module', () => ({
  visitsMapModule: {
    load: () => chunkModule().load(),
    reset: () => chunkModule().reset(),
  },
}))

const visit = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  workDate: '2026-11-18',
  startedAt: '2026-11-18T03:10:00.000Z',
  caseId: 7,
  caseNumber: 'А-12/2026',
  caseClosedAt: null,
  region: 'Бишкек',
  locality: 'Бишкек',
  street: 'Чуй 1',
  latitude: 42.8746,
  longitude: 74.5698,
  accuracyM: 12,
  durationMs: 12_000,
  sizeBytes: 1_000_000,
  mediaDeletedAt: null,
  accountId: 3,
  fullName: 'Асанов Бакыт',
  pssiName: 'ПССИ Октябрьского района',
  ...over,
})

const DAY_VISITS = [
  visit(),
  visit({ id: 'v2', startedAt: '2026-11-18T04:20:00.000Z', fullName: 'Бекова Айгуль', caseNumber: 'Б-3/2026' }),
  visit({ id: 'v3', region: 'Чуйская область', fullName: 'Осмонов Эркин', caseId: 8, caseNumber: 'В-9/2026' }),
  visit({ id: 'v4', region: 'Новая область', fullName: 'Токтогулов Нурлан', caseId: 9 }),
]

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface Seen {
  method: string
  url: URL
}

/** `map` отвечает на каждый запрос карты по очереди; последний ответ повторяется. */
function stubApi({
  map = [(day: string) => jsonResponse({ day, items: DAY_VISITS })],
  permissions = ['videoReports.view'],
}: {
  map?: ((day: string) => Response | Promise<Response>)[]
  permissions?: string[]
} = {}): Seen[] {
  const seen: Seen[] = []
  let mapCall = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      const url = new URL(String(input), 'http://localhost')
      seen.push({ method, url })
      const path = decodeURIComponent(url.pathname)
      if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture({ permissions }))
      if (path.endsWith('/config-options')) {
        return jsonResponse([
          { id: 1, category: 'subdivision', value: 'ПССИ Октябрьского района', regionId: null, region: null },
          { id: 2, category: 'subdivision', value: 'ПССИ Аламединского района', regionId: 3, region: { id: 3, name: 'Чуйская область' } },
        ])
      }
      if (path.endsWith('/subdivision-regions')) return jsonResponse([{ id: 3, name: 'Чуйская область' }])
      if (method === 'GET' && path.endsWith('/video-reports/map')) {
        const answer = map[Math.min(mapCall, map.length - 1)]
        mapCall += 1
        return answer(url.searchParams.get('day') ?? '')
      }
      if (method === 'PATCH' && path.startsWith('/api/video-cases/')) {
        return jsonResponse({ id: 7, number: 'А-12/2026', closedAt: '2026-11-18T06:00:00.000Z', closedBy: 'boss' })
      }
      throw new Error(`Неожиданный запрос ${method} ${path}`)
    }),
  )
  return seen
}

const mapCalls = (seen: Seen[]) =>
  seen.filter((call) => call.method === 'GET' && call.url.pathname.endsWith('/video-reports/map'))

const panel = () => screen.getByRole('complementary')

async function renderTab() {
  renderWithProviders(<VisitsMapTab />)
  await screen.findByTestId('visits-map')
}

describe('VisitsMapTab', () => {
  beforeEach(() => {
    // 03:00 UTC — 09:00 по Бишкеку, 18 ноября: день по умолчанию — день Бишкека.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-18T03:00:00.000Z'))
    mapProps.current = null
    chunk.load = vi.fn(async () => FAKE_MODULE)
    const load = chunk.load
    chunk.module = retryableImport(() => load())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // Карта — всегда один день и без постраничности: `limit`/`offset` сервер
  // с `forbidNonWhitelisted` отверг бы 400.
  it('should_ask_for_one_day_with_the_filters_and_without_paging', async () => {
    const seen = stubApi()
    const user = userEvent.setup()
    await renderTab()

    const first = mapCalls(seen)[0].url.searchParams
    expect([...first.keys()]).toEqual(['day'])
    expect(first.get('day')).toBe('2026-11-18')

    await pickOption(user, screen.getByRole('combobox', { name: 'Район (ПССИ)' }), 'ПССИ Октябрьского района')
    await waitFor(() =>
      expect(mapCalls(seen).at(-1)?.url.searchParams.get('pssi')).toBe('ПССИ Октябрьского района'),
    )
    await user.type(screen.getByLabelText('Номер дела'), ' а-12/2026 ')
    await user.click(screen.getByRole('button', { name: 'Найти по номеру дела' }))
    await waitFor(() => expect(mapCalls(seen).at(-1)?.url.searchParams.get('case')).toBe('а-12/2026'))
    expect(mapCalls(seen).at(-1)?.url.searchParams.has('limit')).toBe(false)
    expect(mapCalls(seen).at(-1)?.url.searchParams.has('offset')).toBe(false)
  })

  it('should_count_the_day_by_region_and_keep_a_region_without_shape', async () => {
    stubApi()
    await renderTab()

    expect(within(panel()).getByText('Выездов за день: 4')).toBeInTheDocument()
    const bishkek = within(panel()).getByRole('button', { name: /Бишкек/ })
    expect(bishkek).toHaveTextContent('2')
    // Новое значение справочника: границ на карте нет, но из счёта оно не пропало.
    const unmapped = within(panel()).getByRole('button', { name: /Новая область/ })
    expect(unmapped).toHaveTextContent('нет границ на карте')
    expect(unmapped).toHaveTextContent('1')
    // Область без выездов тоже в списке — с нулём.
    expect(within(panel()).getByRole('button', { name: /Ошская область/ })).toHaveTextContent('0')
    expect(mapProps.current?.items).toHaveLength(4)
  })

  it('should_narrow_the_list_to_the_selected_region', async () => {
    stubApi()
    const user = userEvent.setup()
    await renderTab()

    await act(async () => mapProps.current?.onSelectRegion('Бишкек'))

    expect(mapProps.current?.selectedRegion).toBe('Бишкек')
    expect(within(panel()).getByRole('button', { name: /09:10.*Асанов Бакыт/ })).toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: /10:20.*Бекова Айгуль/ })).toBeInTheDocument()
    expect(within(panel()).queryByText('Осмонов Эркин')).not.toBeInTheDocument()

    await user.click(within(panel()).getByRole('button', { name: 'Все области' }))
    expect(mapProps.current?.selectedRegion).toBeNull()
    expect(within(panel()).getByRole('button', { name: /Чуйская область/ })).toBeInTheDocument()
  })

  it('should_show_the_visit_card_with_its_video_for_a_selected_point', async () => {
    stubApi()
    const user = userEvent.setup()
    await renderTab()

    await act(async () => mapProps.current?.onSelectReport('v3'))

    expect(mapProps.current?.selectedReportId).toBe('v3')
    expect(within(panel()).getByText('Осмонов Эркин')).toBeInTheDocument()
    expect(within(panel()).getByText('Дело № В-9/2026')).toBeInTheDocument()
    expect(
      within(panel()).getByRole('button', { name: 'Смотреть видео по делу № В-9/2026' }),
    ).toBeInTheDocument()

    await user.click(within(panel()).getByRole('button', { name: 'К списку' }))
    expect(mapProps.current?.selectedReportId).toBeNull()
    expect(within(panel()).getByText('Выездов за день: 4')).toBeInTheDocument()
  })

  // Кластер выездов с одинаковыми координатами не расходится на карте —
  // панель показывает карточку каждого.
  it('should_show_a_card_for_every_visit_of_a_group', async () => {
    stubApi()
    await renderTab()

    await act(async () => mapProps.current?.onSelectGroup(['v2', 'v1']))

    expect(within(panel()).getByText('Выезды в одной точке: 2')).toBeInTheDocument()
    expect(within(panel()).getAllByRole('article')).toHaveLength(2)
    const names = within(panel())
      .getAllByRole('article')
      .map((card) => (within(card).getByText(/Асанов Бакыт|Бекова Айгуль/).textContent))
    // По времени выезда, а не в порядке кластера.
    expect(names).toEqual(['Асанов Бакыт', 'Бекова Айгуль'])
  })

  it('should_drop_the_selection_when_the_day_changes', async () => {
    const seen = stubApi()
    const user = userEvent.setup()
    await renderTab()

    await act(async () => mapProps.current?.onSelectRegion('Бишкек'))
    await act(async () => mapProps.current?.onSelectReport('v1'))
    await pickDate(user, screen.getByLabelText('День'), '2026-11-17')

    await waitFor(() => expect(mapCalls(seen).at(-1)?.url.searchParams.get('day')).toBe('2026-11-17'))
    await waitFor(() => expect(mapProps.current?.selectedRegion).toBeNull())
    expect(mapProps.current?.selectedReportId).toBeNull()
    expect(await within(panel()).findByText('Выезды за 17.11.2026')).toBeInTheDocument()
  })

  // Пока грузится другой день, на экране прежний — помеченный как устаревший,
  // и заголовок не выдаёт прошлый день за новый.
  it('should_mark_the_previous_day_as_stale_while_the_next_one_loads', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({
      map: [
        (day) => jsonResponse({ day, items: DAY_VISITS }),
        () => new Promise<Response>((resolve) => (answer = resolve)),
      ],
    })
    const user = userEvent.setup()
    await renderTab()

    await pickDate(user, screen.getByLabelText('День'), '2026-11-17')

    await waitFor(() => expect(panel()).toHaveAttribute('aria-busy', 'true'))
    expect(within(panel()).getByText('Выезды за 18.11.2026')).toBeInTheDocument()
    await act(async () => answer(jsonResponse({ day: '2026-11-17', items: [] })))

    await waitFor(() => expect(panel()).toHaveAttribute('aria-busy', 'false'))
    expect(within(panel()).getByText('Выезды за 17.11.2026')).toBeInTheDocument()
    expect(within(panel()).getByText('В этот день выездов нет.')).toBeInTheDocument()
  })

  // Превышение предела не повторяется: ответ был бы тем же, а текст
  // появлялся бы только после паузы повтора.
  it('should_explain_a_day_with_too_many_visits_without_retrying', async () => {
    const seen = stubApi({
      map: [
        () => jsonResponse({ statusCode: 422, code: 'MAP_TOO_MANY', message: 'Too many visits' }, 422),
      ],
    })
    renderWithProviders(<VisitsMapTab />)

    expect(
      await screen.findByText(/За этот день выездов больше, чем карта показывает за раз/),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('visits-map')).not.toBeInTheDocument()
    expect(mapCalls(seen)).toHaveLength(1)
  })

  // Сбой сервера — понятный текст и «Повторить», который перечитывает день.
  // Один автоматический повтор хук делает сам — отказ показывается после него.
  it('should_explain_a_failed_request_and_load_the_day_on_retry', async () => {
    const seen = stubApi({
      map: [
        () => jsonResponse({ statusCode: 500, message: 'Internal server error' }, 500),
        () => jsonResponse({ statusCode: 500, message: 'Internal server error' }, 500),
        (day) => jsonResponse({ day, items: DAY_VISITS }),
      ],
    })
    const user = userEvent.setup()
    renderWithProviders(<VisitsMapTab />)

    const retry = await screen.findByRole('button', { name: 'Повторить' }, { timeout: 5000 })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByTestId('visits-map')).not.toBeInTheDocument()
    expect(mapCalls(seen)).toHaveLength(2)

    await user.click(retry)

    expect(await screen.findByTestId('visits-map')).toBeInTheDocument()
    expect(within(panel()).getByText('Выездов за день: 4')).toBeInTheDocument()
    expect(mapCalls(seen)).toHaveLength(3)
  })

  // Чанк карты не загрузился: страница не падает, техническое сообщение не
  // показывается, «Повторить» грузит чанк заново.
  it('should_explain_a_failed_map_chunk_and_load_it_again_on_retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(chunk.load!).mockRejectedValueOnce(
      new TypeError('Failed to fetch dynamically imported module: /assets/video-visits-map.js'),
    )
    stubApi()
    renderWithProviders(<VisitsMapTab />)

    expect(await screen.findByText(/Не удалось загрузить карту/)).toBeInTheDocument()
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument()

    // Клик — в ожидаемом `act`: повтор сразу подвешивает дерево на новой
    // загрузке чанка, и React в тестовом режиме досматривает её только внутри
    // `await act(...)` (userEvent оборачивает клик в синхронный `act`).
    const retry = screen.getByRole('button', { name: 'Повторить' })
    await act(async () => {
      fireEvent.click(retry)
    })

    expect(await screen.findByTestId('visits-map')).toBeInTheDocument()
    expect(chunk.load).toHaveBeenCalledTimes(2)
  })

  // Старого чанка после выкатки уже нет — помогает только перезагрузка.
  it('should_reload_the_page_from_the_map_failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(chunk.load!).mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'))
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<VisitsMapTab />)

    await user.click(await screen.findByRole('button', { name: 'Обновить страницу' }))

    expect(reload).toHaveBeenCalledTimes(1)
  })

  // Закрыли дело из карточки — карта перечитывается; выезда, которого в новом
  // ответе нет, панель не показывает призраком.
  it('should_drop_a_selected_visit_that_is_gone_after_a_refetch', async () => {
    stubApi({
      permissions: ['videoReports.view', 'videoReports.manage'],
      map: [
        (day) => jsonResponse({ day, items: DAY_VISITS }),
        (day) => jsonResponse({ day, items: DAY_VISITS.filter((item) => item.id !== 'v1') }),
      ],
    })
    const user = userEvent.setup()
    await renderTab()

    await act(async () => mapProps.current?.onSelectReport('v1'))
    await user.click(await within(panel()).findByRole('button', { name: 'Закрыть дело' }))

    await waitFor(() => expect(within(panel()).getByText('Выездов за день: 3')).toBeInTheDocument())
    expect(mapProps.current?.selectedReportId).toBeNull()
    expect(within(panel()).queryByRole('article')).not.toBeInTheDocument()
  })

  it('should_show_a_name_with_markup_as_plain_text', async () => {
    const name = '<img src=x onerror=alert(1)>'
    stubApi({ map: [(day) => jsonResponse({ day, items: [visit({ fullName: name })] })] })
    await renderTab()

    await act(async () => mapProps.current?.onSelectRegion('Бишкек'))

    expect(within(panel()).getByText(name)).toBeInTheDocument()
    expect(panel().querySelector('img[src="x"]')).toBeNull()
  })
})
