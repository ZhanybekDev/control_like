import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  renderWithProviders,
  stubCamera,
  stubGeolocation,
  stubMediaRecorder,
} from '@/shared/lib/test-utils'
import { Button } from '@/shared/ui'
import { RecordVideoReportDialog } from './record-video-report-dialog'

const TOKEN = 'eyJzIjoiMSJ9.c2ln'

const BISHKEK = { latitude: 42.8746, longitude: 74.5698, accuracy: 11.6 }
const ALAMEDIN = { latitude: 42.9012, longitude: 74.6321, accuracy: 25 }

const session = (over: Partial<{ token: string; expiresInMs: number }> = {}) => ({
  token: TOKEN,
  startedAt: '2026-11-18T05:00:00.000Z',
  expiresInMs: 600_000,
  caseNumber: 'А-12/2026',
  ...over,
})

const savedReport = {
  id: '6f9619ff-8b86-d011-b42d-00c04fc964ff',
  workDate: '2026-11-18',
  startedAt: '2026-11-18T05:00:00.000Z',
  caseId: 1,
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
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface Seen {
  method: string
  path: string
  body: unknown
}

/**
 * Сервер диалога: своя карточка с ПССИ, справочники, сессии и загрузка.
 * `sessions` — ответы на выдачу сессий по очереди; последний повторяется.
 */
const ALAMEDIN_PSSI = {
  id: 1,
  category: 'subdivision',
  value: 'ПССИ Аламединского района',
  regionId: 3,
  region: { id: 3, name: 'Чуйская область' },
}

function stubApi({
  sessions = [jsonResponse(session(), 201)],
  upload = () => jsonResponse(savedReport, 201),
  pssiName = 'ПССИ Аламединского района',
  subdivisions = [ALAMEDIN_PSSI],
}: {
  sessions?: (Response | Promise<Response>)[]
  upload?: () => Response
  pssiName?: string
  subdivisions?: unknown[]
} = {}): Seen[] {
  const seen: Seen[] = []
  let sessionCall = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      const path = decodeURIComponent(new URL(String(url), 'http://localhost').pathname)
      const body = options?.body instanceof FormData ? options.body : options?.body ? JSON.parse(String(options.body)) : null
      seen.push({ method, path, body })
      if (path.endsWith('/accounts/me')) {
        return jsonResponse({ id: 9, pssiName })
      }
      if (path.endsWith('/config-options')) return jsonResponse(subdivisions)
      if (path.endsWith('/subdivision-regions')) {
        // Как на стенде: справочник отдаёт области страны, «Бишкека» в нём нет.
        return jsonResponse([
          { id: 3, name: 'Чуйская область' },
          { id: 5, name: 'Ошская область' },
        ])
      }
      if (method === 'POST' && path.endsWith('/video-reports/me/sessions')) {
        const response = await sessions[Math.min(sessionCall, sessions.length - 1)]
        sessionCall += 1
        return response.clone()
      }
      if (method === 'POST' && /\/video-reports\/me\/sessions\/[^/]+\/video$/.test(path)) {
        return upload()
      }
      throw new Error(`Неожиданный запрос ${method} ${path}`)
    }),
  )
  return seen
}

function renderDialog() {
  return renderWithProviders(
    <RecordVideoReportDialog trigger={<Button>Записать выезд</Button>} />,
  )
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Записать выезд' }))
  await user.type(await screen.findByLabelText('Номер дела'), 'а-12/2026')
  await user.type(screen.getByLabelText('Район или город'), 'Аламедин')
  await user.type(screen.getByLabelText('Улица, дом'), 'Ленина 5')
}

/** Заполненная форма → камера; возвращает кнопку «Начать запись», когда камера готова. */
async function toCameraFromFilledForm(user: ReturnType<typeof userEvent.setup>) {
  // Область подставилась из своего ПССИ — выбирать её на каждом выезде не надо.
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
  )
  await user.click(screen.getByRole('button', { name: 'К записи' }))
  const start = await screen.findByRole('button', { name: /Начать запись/ })
  await waitFor(() => expect(start).toBeEnabled())
  return start
}

async function toCamera(user: ReturnType<typeof userEvent.setup>) {
  await fillForm(user)
  return toCameraFromFilledForm(user)
}

const sessionPosts = (seen: Seen[]) =>
  seen.filter((call) => call.method === 'POST' && call.path.endsWith('/video-reports/me/sessions'))

describe('RecordVideoReportDialog', () => {
  // Без геопозиции к камере не пускают — каждому тесту она разрешена, тесты
  // отказа подменяют её своим вызовом.
  beforeEach(() => {
    stubGeolocation({ coords: BISHKEK })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // Закрытое дело отвергается до камеры: снимать ролик, который сервер не
  // примет, незачем, и номер можно исправить на месте.
  it('should_refuse_a_closed_case_before_opening_the_camera', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubApi({
      sessions: [
        jsonResponse({ statusCode: 409, code: 'CASE_CLOSED', message: 'Case is closed' }, 409),
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'К записи' }))

    expect(
      await screen.findByText('Дело закрыто — по нему видео не принимаются'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Номер дела')).toHaveAttribute('aria-invalid', 'true')
    expect(camera.getUserMedia).not.toHaveBeenCalled()
  })

  it('should_offer_no_file_picker_at_any_step', async () => {
    stubCamera()
    stubMediaRecorder()
    stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    expect(document.querySelector('input[type="file"]')).toBeNull()
    const start = await toCameraFromFilledForm(user)
    expect(document.querySelector('input[type="file"]')).toBeNull()
    await user.click(start)
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await screen.findByLabelText('Снятое видео')
    expect(document.querySelector('input[type="file"]')).toBeNull()
  })

  /**
   * Основной путь: живая запись → просмотр → отправка. Дело в форме загрузки
   * не уходит — сервер берёт его из подписанной сессии и лишнее поле отвергает.
   */
  it('should_send_the_recording_with_the_address_and_position_but_without_the_case_number', async () => {
    const camera = stubCamera()
    const media = stubMediaRecorder()
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    const start = await toCamera(user)
    expect(camera.getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        audio: true,
        video: expect.objectContaining({ facingMode: 'environment' }),
      }),
    )
    expect(sessionPosts(seen)[0].body).toEqual({ caseNumber: 'а-12/2026' })

    await user.click(start)
    expect(media.recorders[0].options).toEqual({
      mimeType: 'video/webm;codecs=vp9,opus',
      videoBitsPerSecond: 1_000_000,
    })
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    expect(await screen.findByLabelText('Снятое видео')).toHaveAttribute('src', 'blob:recording')
    // Камера погашена сразу после записи: для просмотра снятого она не нужна.
    expect(camera.released()).toBe(true)
    expect(screen.getByText('Геопозиция получена (точность ±12 м)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const upload = seen.find((call) => call.path.endsWith('/video'))
    expect(upload?.path).toBe(`/api/video-reports/me/sessions/${TOKEN}/video`)
    const form = upload?.body as FormData
    expect(form.get('file')).toBeInstanceOf(Blob)
    expect(form.get('region')).toBe('Чуйская область')
    expect(form.get('locality')).toBe('Аламедин')
    expect(form.get('street')).toBe('Ленина 5')
    expect(form.has('caseNumber')).toBe(false)
    expect(form.get('latitude')).toBe('42.8746')
    expect(form.get('longitude')).toBe('74.5698')
    expect(form.get('accuracyM')).toBe('12')
  })

  // Без геопозиции сервер видео не примет — камера не открывается, сессия не
  // берётся, а человек видит, где разрешить геопозицию.
  it('should_not_open_the_camera_without_the_position_and_explain_how_to_allow_it', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubGeolocation({ errorCode: 1 })
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))

    expect(await screen.findByText(/Доступ к геопозиции запрещён/)).toBeInTheDocument()
    expect(screen.getByText(/«Геоданные» → «Разрешить»/)).toBeInTheDocument()
    expect(screen.getByText(/«Настройки веб-сайта» → «Геопозиция»/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeEnabled()
    expect(camera.getUserMedia).not.toHaveBeenCalled()
    expect(sessionPosts(seen)).toHaveLength(0)
  })

  it('should_go_to_the_camera_after_allowing_the_position_and_retrying', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubGeolocation({ errorCode: 1 })
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))
    await screen.findByText(/Доступ к геопозиции запрещён/)

    stubGeolocation({ coords: BISHKEK })
    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByRole('button', { name: /Начать запись/ })).toBeInTheDocument()
    expect(camera.getUserMedia).toHaveBeenCalledTimes(1)
    expect(sessionPosts(seen)).toHaveLength(1)
  })

  // Второй `getCurrentPosition` поверх первого не запускается: «Повторить»
  // неактивна, пока браузер отвечает.
  it('should_keep_retry_disabled_while_the_position_is_being_requested', async () => {
    stubCamera()
    stubMediaRecorder()
    stubGeolocation({ errorCode: 3 })
    stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))
    expect(
      await screen.findByText(/Ответьте на запрос браузера о геопозиции и нажмите «Повторить»/),
    ).toBeInTheDocument()

    const geo = stubGeolocation({ pending: true })
    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(screen.getByRole('button', { name: 'Повторить' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'К записи' })).toBeDisabled()
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1)

    await act(async () => geo.answer(BISHKEK))
    expect(await screen.findByRole('button', { name: /Начать запись/ })).toBeInTheDocument()
  })

  // Позиция «по IP» грубее, чем принимает сервер: снимать незачем — видео
  // отвергли бы 400 уже после загрузки.
  it('should_not_open_the_camera_with_a_position_too_coarse_for_the_server', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubGeolocation({ coords: { latitude: 42.87, longitude: 74.59, accuracy: 250_000 } })
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))

    expect(await screen.findByText(/Не удалось определить геопозицию/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeEnabled()
    expect(camera.getUserMedia).not.toHaveBeenCalled()
    expect(sessionPosts(seen)).toHaveLength(0)
  })

  // Справочник областей отдаёт семь областей без «Бишкека», а у ПССИ Бишкека
  // область — «Бишкек»: бишкекский судисполнитель всё равно получает свою
  // область подставленной и может выбрать её в списке.
  it('should_offer_and_prefill_a_region_known_only_from_the_subdivisions', async () => {
    stubCamera()
    stubMediaRecorder()
    const seen = stubApi({
      pssiName: 'ПССИ Октябрьского района',
      subdivisions: [
        ALAMEDIN_PSSI,
        {
          id: 2,
          category: 'subdivision',
          value: 'ПССИ Октябрьского района',
          regionId: 8,
          region: { id: 8, name: 'Бишкек' },
        },
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Записать выезд' }))
    const regionField = await screen.findByRole('combobox', { name: 'Область' })
    await waitFor(() => expect(regionField).toHaveTextContent('Бишкек'))

    await user.click(regionField)
    const bishkek = await screen.findByRole('option', { name: 'Бишкек' })
    expect(screen.getByRole('option', { name: 'Чуйская область' })).toBeInTheDocument()
    await user.click(bishkek)

    await user.type(screen.getByLabelText('Номер дела'), 'а-12/2026')
    await user.type(screen.getByLabelText('Район или город'), 'Октябрьский')
    await user.type(screen.getByLabelText('Улица, дом'), 'Чуй 1')
    await user.click(screen.getByRole('button', { name: 'К записи' }))
    await user.click(await screen.findByRole('button', { name: /Начать запись/ }))
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await user.click(await screen.findByRole('button', { name: 'Отправить' }))

    await waitFor(() => expect(seen.some((call) => call.path.endsWith('/video'))).toBe(true))
    const form = seen.find((call) => call.path.endsWith('/video'))?.body as FormData
    expect(form.get('region')).toBe('Бишкек')
  })

  it('should_explain_that_the_position_needs_https', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubGeolocation({ insecure: true })
    stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))

    expect(await screen.findByText(/начинается с https:\/\//)).toBeInTheDocument()
    expect(camera.getUserMedia).not.toHaveBeenCalled()
  })

  // Точка берётся заново на каждое «К записи»: снимают там, куда приехали, а
  // не там, где открыли окно.
  it('should_take_a_fresh_position_on_every_way_to_the_camera', async () => {
    stubCamera()
    stubMediaRecorder()
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await toCamera(user)
    await user.click(screen.getByRole('button', { name: 'Назад' }))
    const geo = stubGeolocation({ coords: ALAMEDIN })
    await user.click(await screen.findByRole('button', { name: 'К записи' }))
    const start = await screen.findByRole('button', { name: /Начать запись/ })
    await waitFor(() => expect(start).toBeEnabled())
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1)

    await user.click(start)
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    expect(await screen.findByText('Геопозиция получена (точность ±25 м)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Отправить' }))

    await waitFor(() => expect(seen.some((call) => call.path.endsWith('/video'))).toBe(true))
    const form = seen.find((call) => call.path.endsWith('/video'))?.body as FormData
    expect(form.get('latitude')).toBe('42.9012')
    expect(form.get('longitude')).toBe('74.6321')
    expect(form.get('accuracyM')).toBe('25')
  })

  it('should_not_take_a_session_after_the_dialog_closes_during_the_position_request', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    const geo = stubGeolocation({ pending: true })
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))
    expect(await screen.findByText('Определяю геопозицию…')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await act(async () => geo.answer(BISHKEK))

    expect(sessionPosts(seen)).toHaveLength(0)
    expect(camera.getUserMedia).not.toHaveBeenCalled()
  })

  it('should_stop_recording_by_itself_at_thirty_seconds', async () => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    })
    stubCamera()
    const media = stubMediaRecorder()
    stubApi()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderDialog()

    await user.click(await toCamera(user))
    expect(media.recorders[0].state).toBe('recording')

    await act(async () => {
      vi.advanceTimersByTime(29_000)
    })
    expect(media.recorders[0].state).toBe('recording')
    await act(async () => {
      vi.advanceTimersByTime(1_000)
    })

    expect(media.recorders[0].state).toBe('inactive')
    expect(await screen.findByLabelText('Снятое видео')).toBeInTheDocument()
  })

  // Время на кадре — момент выдачи сессии, поэтому сессия берётся на каждое
  // «Начать запись»: сколько бы человек ни простоял в предпросмотре, метка
  // совпадает с началом съёмки. Ролик уходит по сессии этой записи.
  it('should_take_a_fresh_session_for_every_recording', async () => {
    stubCamera()
    const media = stubMediaRecorder()
    const seen = stubApi({
      sessions: [
        jsonResponse(session({ token: 'case-check' }), 201),
        jsonResponse(session({ token: 'recording' }), 201),
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    const start = await toCamera(user)
    expect(sessionPosts(seen)).toHaveLength(1)
    await user.click(start)

    await waitFor(() => expect(media.recorders).toHaveLength(1))
    expect(sessionPosts(seen)).toHaveLength(2)
    expect(sessionPosts(seen)[1].body).toEqual({ caseNumber: 'а-12/2026' })

    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await user.click(await screen.findByRole('button', { name: 'Отправить' }))
    await waitFor(() =>
      expect(seen.some((call) => call.path.endsWith('/video'))).toBe(true),
    )
    expect(seen.find((call) => call.path.endsWith('/video'))?.path).toBe(
      '/api/video-reports/me/sessions/recording/video',
    )
  })

  // Пока шёл запрос сессии перед записью, человек нажал «Назад»: ответ,
  // пришедший потом, запись не запускает и необработанной ошибки не даёт.
  it('should_not_start_recording_after_going_back_during_the_session_request', async () => {
    stubCamera()
    const media = stubMediaRecorder()
    let answer: (response: Response) => void = () => undefined
    stubApi({
      sessions: [
        jsonResponse(session(), 201),
        new Promise<Response>((resolve) => (answer = resolve)),
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))
    await user.click(screen.getByRole('button', { name: 'Назад' }))
    expect(await screen.findByLabelText('Номер дела')).toBeInTheDocument()
    await act(async () => answer(jsonResponse(session(), 201)))

    expect(media.recorders).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'К записи' })).toBeEnabled()
  })

  it('should_not_start_recording_after_the_dialog_closes_during_the_session_request', async () => {
    const camera = stubCamera()
    const media = stubMediaRecorder()
    let answer: (response: Response) => void = () => undefined
    stubApi({
      sessions: [
        jsonResponse(session(), 201),
        new Promise<Response>((resolve) => (answer = resolve)),
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await act(async () => answer(jsonResponse(session(), 201)))

    expect(media.recorders).toHaveLength(0)
    expect(camera.released()).toBe(true)
  })

  // Дело закрыли, пока человек стоял у камеры: перевыпуск сессии это ловит,
  // камера гаснет, форма показывает причину.
  it('should_return_to_the_form_when_the_case_closes_before_recording', async () => {
    const camera = stubCamera()
    const media = stubMediaRecorder()
    stubApi({
      sessions: [
        jsonResponse(session(), 201),
        jsonResponse({ statusCode: 409, code: 'CASE_CLOSED', message: 'Case is closed' }, 409),
      ],
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))

    expect(
      await screen.findByText('Дело закрыто — по нему видео не принимаются'),
    ).toBeInTheDocument()
    expect(media.recorders).toHaveLength(0)
    expect(camera.released()).toBe(true)
  })

  // Переснять — снова камера, а новый дубль берёт свою сессию на «Начать
  // запись», с повторной проверкой дела.
  it('should_reopen_the_camera_and_take_a_new_session_for_a_retake', async () => {
    const camera = stubCamera()
    const media = stubMediaRecorder()
    const seen = stubApi()
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await user.click(await screen.findByRole('button', { name: 'Переснять' }))

    await waitFor(() => expect(camera.getUserMedia).toHaveBeenCalledTimes(2))
    const start = await screen.findByRole('button', { name: /Начать запись/ })
    await waitFor(() => expect(start).toBeEnabled())
    await user.click(start)

    await waitFor(() => expect(media.recorders).toHaveLength(2))
    expect(sessionPosts(seen)).toHaveLength(3)
  })

  it('should_release_the_camera_when_the_dialog_closes', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    stubApi()
    const user = userEvent.setup()
    renderDialog()

    await toCamera(user)
    expect(camera.released()).toBe(false)
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(camera.released()).toBe(true)
  })

  it('should_explain_a_denied_camera', async () => {
    const camera = stubCamera()
    camera.getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
    stubMediaRecorder()
    stubApi()
    const user = userEvent.setup()
    renderDialog()

    await fillForm(user)
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Область' })).toHaveTextContent('Чуйская область'),
    )
    await user.click(screen.getByRole('button', { name: 'К записи' }))

    expect(await screen.findByText(/Доступ к камере запрещён/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
  })

  it('should_explain_an_already_used_session', async () => {
    stubCamera()
    stubMediaRecorder()
    stubApi({
      upload: () =>
        jsonResponse({ statusCode: 409, code: 'SESSION_USED', message: 'Session used' }, 409),
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await user.click(await screen.findByRole('button', { name: 'Отправить' }))

    expect(
      await screen.findByText('Это видео уже отправлено. Чтобы добавить ещё одно, переснимите.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('should_explain_an_expired_session', async () => {
    stubCamera()
    stubMediaRecorder()
    stubApi({
      upload: () => jsonResponse({ statusCode: 410, message: 'Gone' }, 410),
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(await toCamera(user))
    await user.click(screen.getByRole('button', { name: 'Остановить' }))
    await user.click(await screen.findByRole('button', { name: 'Отправить' }))

    expect(
      await screen.findByText('Время на отправку истекло — переснимите видео.'),
    ).toBeInTheDocument()
  })
})
