import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { stubCamera } from '@/shared/lib/test-utils'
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
  // Тело отдаётся как есть: с приходом кадра это FormData, и `String()` над
  // ней превратил бы проверку в сравнение с «[object FormData]».
  onPost?: (url: string, body: BodyInit | null) => unknown,
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        const answer = onPost?.(String(url), options.body ?? null)
        return jsonResponse(answer ?? { screen: 'open', message: 'ок', shift })
      }
      return jsonResponse(state)
    }),
  )
}

describe('CheckinPage', () => {
  beforeEach(() => stubTelegram())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_offer_to_check_in_when_the_day_is_untouched', async () => {
    stubCamera()
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    render(<CheckinPage />)

    expect(
      await screen.findByRole('button', { name: /снять и отметить/i }),
    ).toBeInTheDocument()
  })

  // Правило, обратное вчерашнему: здесь страница И ЕСТЬ экран отметки, её
  // открывают из меню бота осознанно, поэтому камера обязана стартовать сразу.
  it('should_ask_for_the_camera_because_the_page_is_the_check_in_screen', async () => {
    const { getUserMedia } = stubCamera()
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    const { container } = render(<CheckinPage />)

    await waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    expect(container.querySelector('video')).not.toBeNull()
  })

  // Пришёл вечером оставить КПД — съёмки не будет. Разрешение на камеру у него
  // спрашивать не за что, а горящий индикатор он прочтёт как слежку.
  it('should_not_ask_for_the_camera_when_the_day_is_already_marked', async () => {
    const { getUserMedia } = stubCamera()
    stubApi({ screen: 'open', employee: { fullName: 'Иван' }, shift })
    render(<CheckinPage />)

    await screen.findByRole('button', { name: /завершить день/i })
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  // Съёмка закончилась вместе с отметкой: дальше человек печатает отчёт, и
  // камера всё это время работать не должна.
  it('should_release_the_camera_once_the_check_in_is_done', async () => {
    const camera = stubCamera()
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    render(<CheckinPage />)

    const button = await screen.findByRole('button', {
      name: /снять и отметить/i,
    })
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.setup().click(button)

    await waitFor(() => expect(camera.released()).toBe(true))
  })

  it('should_offer_switching_when_the_device_has_two_cameras', async () => {
    stubCamera({ cameras: 2 })
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    render(<CheckinPage />)

    expect(
      await screen.findByRole('button', { name: /тыловую камеру/i }),
    ).toBeInTheDocument()
  })

  // Кнопка, которая ничего не меняет, — обещание, которого устройство не
  // сдержит.
  it('should_hide_switching_when_there_is_only_one_camera', async () => {
    stubCamera({ cameras: 1 })
    stubApi({ screen: 'checkin', employee: { fullName: 'Иван' }, shift: null })
    const { container } = render(<CheckinPage />)

    await waitFor(() => expect(container.querySelector('video')).not.toBeNull())
    expect(
      screen.queryByRole('button', { name: /камеру/i }),
    ).not.toBeInTheDocument()
  })

  it('should_send_the_captured_frame_as_multipart', async () => {
    let sent: unknown = null
    stubCamera()
    stubApi(
      { screen: 'checkin', employee: { fullName: 'Иван' }, shift: null },
      (_url, body) => {
        sent = body
        return { screen: 'open', message: 'Приход отмечен, 09:02', shift }
      },
    )
    render(<CheckinPage />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /снять и отметить/i }))

    await waitFor(() => expect(sent).toBeInstanceOf(FormData))
    expect((sent as FormData).get('photo')).toBeInstanceOf(Blob)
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
    stubCamera()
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
