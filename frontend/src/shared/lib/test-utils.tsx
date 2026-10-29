import type { ReactElement, ReactNode } from 'react'
import {
  render,
  screen,
  within,
  type RenderOptions,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider, TooltipProvider } from '@/shared/ui'
import { monthNames } from './months'

// Сессия, какой её отдаёт /auth/me. Тесты собирают её через этот помощник, а не
// литералом: у сессии семь полей, и `permissions` среди них — забытое поле
// роняет любой компонент, который спрашивает право.
//
// По умолчанию — сотрудник без единого права. Нужны права — передайте их;
// нужен полный доступ — `{ isSuperuser: true }`.
export function sessionFixture(
  over: {
    id?: number
    username?: string
    role?: string
    roleName?: string
    permissions?: string[]
    isSuperuser?: boolean
    mustChangePassword?: boolean
    mustSetPin?: boolean
    missingProfile?: string[]
  } = {},
) {
  return {
    id: 1,
    username: 'u',
    role: 'user',
    roleName: 'Сотрудник',
    permissions: [],
    isSuperuser: false,
    mustChangePassword: false,
    mustSetPin: false,
    missingProfile: [],
    ...over,
  }
}

/** `fetch` на любой запрос отвечает этим JSON — для компонентов, которым нужен один список с сервера. */
export function stubFetchJson(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  )
}

/**
 * Камера в jsdom: `getUserMedia`, перечисление устройств и снимок кадра.
 *
 * jsdom не умеет ни того, ни другого, ни `canvas.toBlob`, поэтому подменяется
 * всё сразу — иначе тест на съёмку проверял бы не код, а заглушки браузера.
 *
 * Подмена прототипов идёт через `vi.spyOn`, а не присваиванием: присвоенное
 * `restoreAllMocks()` не откатывает, а хелпер лежит в `shared` — следующий
 * тест в том же файле получил бы чужой `getContext` и не понял бы почему.
 *
 * `cameras` управляет тем, покажется ли кнопка смены: она появляется только
 * когда камер действительно больше одной. `tracks` копит треки всех открытых
 * потоков — по ним проверяется, что камеру отпустили.
 */
export function stubCamera({ cameras = 1 }: { cameras?: number } = {}) {
  const tracks: { stop: ReturnType<typeof vi.fn> }[] = []
  // Ограничения принимаются явно: тест на переключение камеры читает их из
  // `mock.calls`, а безаргументная заглушка дала бы пустой кортеж.
  const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
    void constraints
    const track = { kind: 'video', stop: vi.fn() }
    tracks.push(track)
    return { getTracks: () => [track] }
  })
  const enumerateDevices = vi.fn(async () =>
    Array.from({ length: cameras }, (_, index) => ({
      kind: 'videoinput',
      deviceId: `cam${index}`,
    })),
  )
  vi.stubGlobal('navigator', {
    ...globalThis.navigator,
    mediaDevices: { getUserMedia, enumerateDevices },
  })

  // Поток назначается в srcObject, play() в jsdom не реализован, а размеры
  // кадра нужны `grabFrame`, иначе он вернёт null и решит, что камера не готова.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280)
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' })),
  )

  /** Все ли открытые потоки погашены. */
  const released = (): boolean =>
    tracks.length > 0 && tracks.every((track) => track.stop.mock.calls.length > 0)

  return { getUserMedia, enumerateDevices, tracks, released }
}

// `route` задаёт стартовый адрес роутера — без него проверка перехода «была на
// одной странице, оказалась на другой» невозможна: MemoryRouter всегда начинал
// бы с «/».
export function renderWithProviders(
  ui: ReactElement,
  options?: RenderOptions & { route?: string },
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[options?.route ?? '/']}>
              {children}
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>
    )
  }
  // `route` читает Wrapper; в render он не идёт — это не опция RTL.
  const renderOptions = { ...options }
  delete renderOptions.route
  return render(ui, { wrapper: Wrapper, ...renderOptions })
}

// Every answer of an object-shaped group set to null, derived from the group
// itself so a fixture cannot fall behind the type it stands for. Used to build
// «answered before this question existed» records.
export function allNull<T extends object>(group: T): T {
  return Object.fromEntries(
    Object.keys(group).map((key) => [key, null]),
  ) as T
}

// Выбор пункта в `SearchableSelect`: открыть список и нажать на вариант.
// Нативного `selectOptions` тут нет — это не `<select>`, а комбобокс с поиском.
export async function pickOption(
  user: ReturnType<typeof userEvent.setup>,
  trigger: HTMLElement,
  optionName: string | RegExp,
): Promise<void> {
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: optionName }))
}

/**
 * Выбор даты в `DatePicker`: открыть календарь и дойти до дня через год и месяц.
 *
 * Набрать дату с клавиатуры нельзя — поле только для чтения, — поэтому ни `type`,
 * ни `fireEvent.change` здесь не работают.
 */
export async function pickDate(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  iso: string,
): Promise<void> {
  const [year, month, day] = iso.split('-').map(Number)

  await user.click(field)
  // Ищем строго внутри самого календаря. По всему документу искать нельзя: рядом
  // может быть раскрыт список с поиском — он рисуется в портале и приносит в
  // body свои кнопки, а «2026» и «Май» там ничем не отличаются от календарных.
  const calendar: Queries = within(await screen.findByRole('menu'))

  // Заголовок ищем по виду, а не по значению: в поле уже может стоять дата, и
  // тогда календарь открыт на её годе, а не на текущем.
  //
  // Сам заголовок из выбора исключаем: он остаётся на экране поверх сетки и
  // совпадает с ней по подписи — и по году («2026» и там, и там), и по месяцу
  // («Май» не сокращается до трёх букв).
  const yearHeader = headerButton(calendar, /^\d{4}$/)
  await user.click(yearHeader)
  await user.click(gridButton(calendar, String(year), yearHeader))

  // Тесты идут по русскому интерфейсу — на нём написаны и сами ожидания.
  const months = monthNames('ru-RU')
  const monthHeader = headerButton(calendar, new RegExp(`^(${months.join('|')})$`))
  await user.click(monthHeader)
  await user.click(gridButton(calendar, months[month - 1].slice(0, 3), monthHeader))

  await user.click(calendar.getByRole('button', { name: String(day) }))
}

type Queries = ReturnType<typeof within>

function gridButton(
  scope: Queries,
  name: string,
  exclude: HTMLElement,
): HTMLElement {
  const match = scope
    .getAllByRole('button', { name })
    .find((button: HTMLElement) => button !== exclude)
  if (!match) throw new Error(`Кнопка календаря не найдена: ${name}`)
  return match
}

function headerButton(
  scope: Queries,
  pattern: RegExp,
): HTMLElement {
  const match = scope
    .getAllByRole('button')
    .find((button: HTMLElement) =>
      pattern.test(button.textContent?.trim() ?? ''),
    )
  if (!match) throw new Error(`Кнопка заголовка календаря не найдена: ${pattern}`)
  return match
}

/**
 * Очистка даты в `DatePicker` с `allowEmpty`.
 *
 * После запрета ручного ввода стереть дату можно только крестиком в календаре —
 * `userEvent.clear` по полю только для чтения ничего не делает.
 */
export async function clearDate(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
): Promise<void> {
  await user.click(field)
  await user.click(screen.getByRole('button', { name: 'Очистить дату' }))
}
