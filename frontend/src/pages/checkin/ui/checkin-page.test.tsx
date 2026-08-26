import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CheckinPage } from './checkin-page'

// Mini App живёт вне провайдеров приложения: личность подтверждает подпись
// Telegram, а не сессия, поэтому renderWithProviders здесь не нужен.
function stubTelegram(): void {
  vi.stubGlobal('Telegram', {
    WebApp: {
      initData: 'signed-init-data',
      ready: vi.fn(),
      expand: vi.fn(),
      close: vi.fn(),
      HapticFeedback: { notificationOccurred: vi.fn() },
    },
  })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const shift = {
  checkinTime: '09:02',
  duration: '3 ч 10 мин',
  flags: [],
}

function stubApi(
  state: unknown,
  onPost?: (url: string, body: string | null) => unknown,
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        const answer = onPost?.(
          String(url),
          options.body === undefined ? null : String(options.body),
        )
        return jsonResponse(answer ?? { screen: 'open', message: 'ок', shift })
      }
      return jsonResponse(state)
    }),
  )
}

describe('CheckinPage', () => {
  beforeEach(() => stubTelegram())
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_to_check_in_when_the_day_is_untouched', async () => {
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    render(<CheckinPage />)

    expect(
      await screen.findByRole('button', { name: /отметить приход/i }),
    ).toBeInTheDocument()
  })

  // Съёмку убрали: страница не должна ни просить камеру, ни держать видео.
  it('should_never_ask_for_the_camera', async () => {
    const getUserMedia = vi.fn()
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    const { container } = render(<CheckinPage />)

    await screen.findByRole('button', { name: /отметить приход/i })

    expect(getUserMedia).not.toHaveBeenCalled()
    expect(container.querySelector('video')).toBeNull()
  })

  it('should_send_a_checkin_without_a_body', async () => {
    let sentBody: string | null = 'не вызывали'
    stubApi(
      { screen: 'checkin', employee: { fullName: 'Иван' }, shift: null },
      (_url, body) => {
        sentBody = body
        return { screen: 'open', message: 'Приход отмечен, 09:02', shift }
      },
    )
    render(<CheckinPage />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /отметить приход/i }))

    await waitFor(() => expect(sentBody).toBeNull())
  })

  // Сервер отдаёт четыре состояния. Три из них страница знала — и показывала
  // «Отметить приход» уже отмеченному дню.
  it('should_show_the_day_as_finished_instead_of_offering_a_second_check_in', async () => {
    stubApi({
      screen: 'done',
      employee: { fullName: 'Иван' },
      shift: { ...shift, duration: '8 ч 15 мин' },
    })
    render(<CheckinPage />)

    expect(await screen.findByText('8 ч 15 мин')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /отметить приход/i }),
    ).not.toBeInTheDocument()
  })

  // Бот просит КПД за автозакрытую смену — значит и оставить его надо здесь же.
  it('should_let_the_report_be_left_after_an_automatic_close', async () => {
    stubApi({
      screen: 'awaiting_report',
      employee: { fullName: 'Иван' },
      shift,
    })
    render(<CheckinPage />)

    expect(
      await screen.findByRole('button', { name: /оставить кпд/i }),
    ).toBeInTheDocument()
  })

  // Повторная отметка ведёт на экран «день отмечен», у которого нет сводки:
  // раньше он требовал summary и рисовал пустую страницу.
  it('should_render_the_finished_screen_even_without_a_summary', async () => {
    stubApi(
      { screen: 'checkin', employee: { fullName: 'Иван' }, shift: null },
      () => ({
        screen: 'done',
        message: 'День уже отмечен.',
        shift: { ...shift, duration: '8 ч' },
      }),
    )
    render(<CheckinPage />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /отметить приход/i }))

    expect(await screen.findByText('День уже отмечен.')).toBeInTheDocument()
    expect(screen.getByText('8 ч')).toBeInTheDocument()
  })
})
