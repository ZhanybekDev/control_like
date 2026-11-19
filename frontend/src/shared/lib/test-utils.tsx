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
import { TooltipProvider } from '@/shared/ui'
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

/**
 * Геопозиция в jsdom: в нём нет ни `navigator.geolocation`, ни
 * `window.isSecureContext`, и без заглушки любой запрос позиции кончается
 * «страница не по https».
 *
 * - `{ coords }` — позиция отдаётся сразу;
 * - `{ errorCode }` — отказ с кодом `GeolocationPositionError` (1 — запрещено,
 *   2 — недоступно, 3 — таймаут);
 * - `{ pending: true }` — ответа нет, пока тест не вызовет `answer()`;
 * - `{ insecure: true }` — страница не в безопасном контексте.
 *
 * Подмена — тем же приёмом, что `stubCamera()` (`navigator` копируется со
 * всем, что уже подменено), поэтому порядок вызова с ней не важен.
 * `getCurrentPosition` — шпион: по нему видно, сколько раз спрашивали позицию.
 */
export function stubGeolocation(
  mode:
    | { coords: { latitude: number; longitude: number; accuracy: number } }
    | { errorCode: 1 | 2 | 3 }
    | { pending: true }
    | { insecure: true },
) {
  let answer: (coords: { latitude: number; longitude: number; accuracy: number }) => void = () =>
    undefined
  const getCurrentPosition = vi.fn((success: PositionCallback, failure?: PositionErrorCallback | null) => {
    if ('coords' in mode) success({ coords: mode.coords } as GeolocationPosition)
    else if ('errorCode' in mode) failure?.({ code: mode.errorCode } as GeolocationPositionError)
    else answer = (coords) => success({ coords } as GeolocationPosition)
  })
  vi.stubGlobal('isSecureContext', !('insecure' in mode))
  vi.stubGlobal('navigator', {
    ...globalThis.navigator,
    geolocation: { getCurrentPosition },
  })
  return {
    getCurrentPosition,
    /** Ответ на последний запрос в режиме `{ pending: true }`. */
    answer: (coords: { latitude: number; longitude: number; accuracy: number }) => answer(coords),
  }
}

/**
 * Запись видео в jsdom: `MediaRecorder` и адрес просмотра снятого ролика.
 *
 * `supported` — какие контейнеры «умеет» браузер: по нему отвечает
 * `isTypeSupported`, и так проверяется выбор типа записи (Safari — только MP4,
 * Chrome — WebM). `stop()` отдаёт данные и событие остановки асинхронно, как
 * настоящий рекордер. `recorders` копит все созданные рекордеры — по ним видно,
 * с каким типом, битрейтом и шагом кусков (`timeslice`) начали запись;
 * `emitChunk()` отдаёт очередной кусок данных, как рекордер с `timeslice`.
 *
 * Подмена — `vi.stubGlobal` и `vi.spyOn`: `unstubAllGlobals()` и
 * `restoreAllMocks()` откатывают их после теста.
 */
export function stubMediaRecorder({
  supported = ['video/webm;codecs=vp9,opus', 'video/webm'],
}: { supported?: string[] } = {}) {
  const recorders: FakeMediaRecorder[] = []

  class FakeMediaRecorder {
    static isTypeSupported = vi.fn((type: string) => supported.includes(type))

    readonly stream: unknown
    readonly options: MediaRecorderOptions | undefined
    readonly mimeType: string
    state: 'inactive' | 'recording' = 'inactive'
    timeslice: number | undefined = undefined
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    onerror: ((event: Event) => void) | null = null

    constructor(stream: unknown, options?: MediaRecorderOptions) {
      this.stream = stream
      this.options = options
      this.mimeType = options?.mimeType ?? ''
      recorders.push(this)
    }

    start(timeslice?: number): void {
      this.state = 'recording'
      this.timeslice = timeslice
    }

    emitChunk(): void {
      this.ondataavailable?.({ data: new Blob(['chunk'], { type: this.mimeType }) })
    }

    stop(): void {
      if (this.state === 'inactive') return
      this.state = 'inactive'
      void Promise.resolve().then(() => {
        this.ondataavailable?.({ data: new Blob(['video'], { type: this.mimeType }) })
        this.onstop?.()
      })
    }
  }

  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recording')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

  return { recorders, isTypeSupported: FakeMediaRecorder.isTypeSupported }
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
          <MemoryRouter initialEntries={[options?.route ?? '/']}>
            {children}
          </MemoryRouter>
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
