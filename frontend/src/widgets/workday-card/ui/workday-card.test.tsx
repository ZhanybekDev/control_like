import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, stubCamera } from '@/shared/lib/test-utils'
import type { MyDay, MyShift } from '@/entities/attendance'
import { WorkdayCard } from './workday-card'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const shift = (over: Partial<MyShift> = {}): MyShift => ({
  workDate: '2026-08-26',
  checkinTime: '09:02',
  checkoutTime: null,
  duration: '3 ч 10 мин',
  flags: [],
  ...over,
})

function stubApi(
  day: MyDay,
  onPost?: (url: string, body: unknown) => void,
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      onPost?.(String(url), JSON.parse(String(options.body)))
      return jsonResponse({ ...day, message: 'готово' })
    }
    return jsonResponse(day)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('WorkdayCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_offer_to_check_in_when_the_day_is_untouched', async () => {
    stubApi({ screen: 'checkin', shift: null })
    renderWithProviders(<WorkdayCard />)

    expect(
      await screen.findByRole('button', { name: /отметить приход/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/один раз в сутки/i)).toBeInTheDocument()
  })

  // Главное: карточка живёт на Главной, и камера не должна запрашиваться у
  // каждого, кто просто открыл страницу. Разрешение спрашивается только после
  // нажатия — иначе браузер запомнит отказ для всего сайта, и человек потом не
  // сможет отметиться, не поняв почему.
  it('should_not_touch_the_camera_until_the_button_is_pressed', async () => {
    const { getUserMedia } = stubCamera()
    stubApi({ screen: 'checkin', shift: null })
    renderWithProviders(<WorkdayCard />)

    await screen.findByRole('button', { name: /отметить приход/i })

    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('should_open_the_capture_dialog_on_the_button', async () => {
    stubCamera()
    stubApi({ screen: 'checkin', shift: null })
    renderWithProviders(<WorkdayCard />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /отметить приход/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /снять и отметить/i }),
    ).toBeInTheDocument()
  })

  /**
   * Написание КПД уехало в раздел, и правило сменило адресата: карточка больше
   * НЕ даёт писать отчёт, а ведёт туда, где его пишут. Отчёт нужен раз в день,
   * а Главную открывают постоянно — держать на ней форму значило показывать её
   * тем, кто зашёл посмотреть дни рождения.
   */
  it('should_not_offer_a_report_field_while_the_shift_is_open', async () => {
    stubApi({ screen: 'open', shift: shift() })
    renderWithProviders(<WorkdayCard />)

    expect(await screen.findByText('09:02')).toBeInTheDocument()
    expect(screen.queryByLabelText('КПД за день')).not.toBeInTheDocument()
  })

  // Вкладка указана в адресе: у того, кто видит чужие отчёты, раздел
  // открывается на общей ленте, и без ?tab=mine кнопка приводила бы его туда,
  // где своего КПД написать негде — ровно так администраторы и оставались без
  // способа сдать отчёт с сайта.
  it('should_lead_to_the_kpd_section_to_finish_the_day', async () => {
    stubApi({ screen: 'open', shift: shift() })
    renderWithProviders(<WorkdayCard />)

    const link = await screen.findByRole('link', { name: /завершить день/i })
    expect(link).toHaveAttribute('href', '/activity?tab=mine')
  })

  // Автозакрытие ставит уход, но отчёт оставляет пустым, и бот наутро просит
  // КПД. Сайт обязан дать его оставить — теперь в разделе, а не здесь.
  it('should_lead_to_the_section_after_an_automatic_close', async () => {
    stubApi({
      screen: 'awaiting_report',
      shift: shift({ workDate: '2026-08-25', checkoutTime: '23:59' }),
    })
    renderWithProviders(<WorkdayCard />)

    const link = await screen.findByRole('link', { name: /написать кпд/i })
    expect(link).toHaveAttribute('href', '/activity?tab=mine')
    expect(screen.getByText(/закрылась\s+автоматически/i)).toBeInTheDocument()
  })

  // Карточка ничего не отправляет сама: единственный её запрос — состояние дня.
  it('should_not_post_anything_from_the_home_card', async () => {
    const fetchMock = stubApi({ screen: 'open', shift: shift() })
    renderWithProviders(<WorkdayCard />)

    await screen.findByRole('link', { name: /завершить день/i })
    expect(
      fetchMock.mock.calls.some(
        ([, options]) => (options as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(false)
  })

  it('should_not_offer_a_second_check_in_once_the_day_is_done', async () => {
    stubApi({
      screen: 'done',
      shift: shift({ checkoutTime: '18:15' }),
    })
    renderWithProviders(<WorkdayCard />)

    expect(await screen.findByText(/день отмечен/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /отметить приход/i }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('18:15')).toBeInTheDocument()
  })

  // Автозакрытие могло не отработать ночью. Тогда «смена идёт» без даты
  // выглядит как ошибка приложения.
  it('should_name_the_date_of_a_shift_left_open_from_an_earlier_day', async () => {
    stubApi({ screen: 'open', shift: shift({ workDate: '2020-01-15' }) })
    renderWithProviders(<WorkdayCard />)

    expect(
      await screen.findByText(/Не завершена смена за 15\.01\.2020/i),
    ).toBeInTheDocument()
  })

  it('should_surface_a_server_refusal_inside_the_dialog', async () => {
    stubCamera()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === 'POST'
          ? jsonResponse({ message: 'Ваш доступ отключён.' }, 403)
          : jsonResponse({ screen: 'checkin', shift: null }),
      ),
    )
    renderWithProviders(<WorkdayCard />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /отметить приход/i }),
    )
    await user.click(
      await screen.findByRole('button', { name: /снять и отметить/i }),
    )

    expect(await screen.findByText(/Ваш доступ отключён/i)).toBeInTheDocument()
  })

  // Кадр уходит multipart: сервер принимает его тем же полем, что и Telegram.
  it('should_send_the_captured_frame_as_multipart', async () => {
    stubCamera()
    let sent: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method === 'POST') {
          sent = options.body
          return jsonResponse({ screen: 'open', shift: shift(), message: 'ок' })
        }
        return jsonResponse({ screen: 'checkin', shift: null })
      }),
    )
    renderWithProviders(<WorkdayCard />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /отметить приход/i }),
    )
    await user.click(
      await screen.findByRole('button', { name: /снять и отметить/i }),
    )

    await waitFor(() => expect(sent).toBeInstanceOf(FormData))
    expect((sent as FormData).get('photo')).toBeInstanceOf(Blob)
  })
})
