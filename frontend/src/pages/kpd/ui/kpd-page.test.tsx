import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { KpdPage } from './kpd-page'

const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const day = (report: string | null) => ({
  day: '2026-09-09',
  report,
  reportFormat: 'text' as const,
  editedByAdmin: false,
})

function stubApi(
  today: ReturnType<typeof day>,
  onWrite?: (method: string, body: unknown) => void,
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      if (method !== 'GET') {
        onWrite?.(method, JSON.parse(String(options?.body)))
        return jsonResponse(day(REPORT))
      }
      return jsonResponse({ employee: { fullName: 'Иван Иванов' }, today })
    }),
  )
}

describe('KpdPage', () => {
  const close = vi.fn()

  beforeEach(() => {
    close.mockClear()
    // Подпись Telegram: без неё страница показывает «откройте из бота», и до
    // формы дело не доходит.
    window.Telegram = {
      WebApp: {
        initData: 'query_id=1&hash=abc',
        ready: () => undefined,
        expand: () => undefined,
        close,
      },
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    delete window.Telegram
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_offer_an_empty_field_when_nothing_is_written_yet', async () => {
    stubApi(day(null))
    renderWithProviders(<KpdPage />)

    expect(await screen.findByRole('textbox')).toHaveValue('')
  })

  // Человек открывает приложение, чтобы дополнить написанное, а не начать с
  // чистого листа.
  it('should_load_the_report_already_written_today', async () => {
    stubApi(day(REPORT))
    renderWithProviders(<KpdPage />)

    expect(await screen.findByRole('textbox')).toHaveValue(REPORT)
  })

  // `PUT`, а не `POST`: связь в телефоне рвётся на полуслове, и повтор запроса
  // обязан приводить к тому же состоянию.
  it('should_send_the_report_with_put', async () => {
    const seen: { method: string; body: unknown }[] = []
    stubApi(day(null), (method, body) => seen.push({ method, body }))
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup()

    await user.type(await screen.findByRole('textbox'), REPORT)
    await user.click(screen.getByRole('button', { name: /Отправить/ }))

    await waitFor(() => expect(seen).toHaveLength(1))
    expect(seen[0].method).toBe('PUT')
    expect(seen[0].body).toEqual({ report: REPORT })
  })

  // «Ок» вместо КПД обесценивает всю затею, и кнопка гаснет до запроса.
  it('should_keep_the_button_disabled_until_the_report_is_long_enough', async () => {
    stubApi(day(null))
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup()

    const button = await screen.findByRole('button', { name: /Отправить/ })
    expect(button).toBeDisabled()

    await user.type(screen.getByRole('textbox'), REPORT)

    expect(button).toBeEnabled()
  })

  it('should_explain_a_server_refusal_instead_of_failing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') {
          return jsonResponse({ message: 'Опишите день хотя бы в 30 символах.' }, 422)
        }
        return jsonResponse({
          employee: { fullName: 'Иван Иванов' },
          today: day(null),
        })
      }),
    )
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup()

    await user.type(await screen.findByRole('textbox'), REPORT)
    await user.click(screen.getByRole('button', { name: /Отправить/ }))

    expect(
      await screen.findByText(/хотя бы в 30 символах/),
    ).toBeInTheDocument()
  })

  // Погасшая кнопка — не подтверждение: по ней не отличить «записано» от «не
  // нажалось». После отправки человек обязан увидеть, что КПД сохранён.
  it('should_confirm_the_report_is_saved_and_close_the_app', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    stubApi(day(null))
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.type(await screen.findByRole('textbox'), REPORT)
    await user.click(screen.getByRole('button', { name: /Отправить/ }))

    expect(await screen.findByText('КПД сохранён')).toBeInTheDocument()
    expect(screen.getByText(/сегодня в \d{2}:\d{2}/)).toBeInTheDocument()
    // Приложение закрывается не мгновенно: подтверждение надо успеть прочитать.
    expect(close).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(1500)
    })

    expect(close).toHaveBeenCalled()
  })

  // Открытая в браузере страница и старый клиент `close()` не исполнят. Обещание
  // «закрываю приложение» тогда становится ложью, и экран от него отказывается.
  it('should_stop_promising_to_close_when_the_client_ignores_it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    stubApi(day(null))
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    await user.type(await screen.findByRole('textbox'), REPORT)
    await user.click(screen.getByRole('button', { name: /Отправить/ }))
    await screen.findByText('КПД сохранён')

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })

    expect(screen.getByText(/Можно закрыть приложение/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Дополнить КПД/ }))
    expect(screen.getByRole('textbox')).toHaveValue(REPORT)
  })

  // КПД уже написан, текст не тронут — кнопке нечего сохранять, и она обязана
  // сказать об этом, а не просто погаснуть.
  it('should_say_why_the_button_is_off_when_nothing_changed', async () => {
    stubApi(day(REPORT))
    renderWithProviders(<KpdPage />)

    expect(await screen.findByRole('textbox')).toHaveValue(REPORT)
    expect(screen.getByText(/сохранять пока нечего/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Сохранить изменения/ })).toBeDisabled()
  })

  // Оборвавшаяся связь не даёт ни ответа, ни ошибки: без таймаута человек до
  // вечера смотрел бы на «Отправляю…», не зная, дошёл КПД или нет.
  it('should_explain_a_lost_connection_and_offer_another_try', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') {
          throw new DOMException('timed out', 'TimeoutError')
        }
        return jsonResponse({
          employee: { fullName: 'Иван Иванов' },
          today: day(null),
        })
      }),
    )
    renderWithProviders(<KpdPage />)
    const user = userEvent.setup()

    await user.type(await screen.findByRole('textbox'), REPORT)
    await user.click(screen.getByRole('button', { name: /Отправить/ }))

    expect(await screen.findByText(/Связь прервалась/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Попробовать снова/ }),
    ).toBeEnabled()
  })

  // Без подписи подтвердить личность нечем, и честнее сказать об этом, чем
  // показывать пустой экран.
  it('should_say_to_open_from_the_bot_without_a_signature', async () => {
    window.Telegram = undefined
    renderWithProviders(<KpdPage />)

    expect(await screen.findByText(/из бота/)).toBeInTheDocument()
  })
})
