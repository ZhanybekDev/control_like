import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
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
  hasReport: false,
  flags: [],
  ...over,
})

function stubApi(
  day: MyDay,
  onPost?: (url: string, body: unknown) => void,
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        onPost?.(String(url), JSON.parse(String(options.body)))
        return jsonResponse({ ...day, message: 'готово' })
      }
      return jsonResponse(day)
    }),
  )
}

const REPORT = 'Разобрал заявки, закрыл три задачи, завтра отчёт'

describe('WorkdayCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_to_check_in_when_the_day_is_untouched', async () => {
    stubApi({ screen: 'checkin', shift: null })
    renderWithProviders(<WorkdayCard />)

    expect(
      await screen.findByRole('button', { name: /отметить приход/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/один раз в сутки/i)).toBeInTheDocument()
  })

  it('should_send_a_checkin_without_any_body_of_its_own', async () => {
    const calls: string[] = []
    stubApi({ screen: 'checkin', shift: null }, (url) => calls.push(url))
    renderWithProviders(<WorkdayCard />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /отметить приход/i }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toContain('/attendance/me/checkin')
  })

  it('should_ask_for_the_report_while_the_shift_is_open', async () => {
    stubApi({ screen: 'open', shift: shift() })
    renderWithProviders(<WorkdayCard />)

    expect(await screen.findByLabelText('КПД за день')).toBeInTheDocument()
    expect(screen.getByText('09:02')).toBeInTheDocument()
  })

  // Тот же минимум, что и на сервере: кнопка гаснет до запроса, но решает он.
  it('should_keep_the_finish_button_disabled_until_the_report_is_long_enough', async () => {
    stubApi({ screen: 'open', shift: shift() })
    renderWithProviders(<WorkdayCard />)
    const user = userEvent.setup()

    const finish = await screen.findByRole('button', { name: /завершить день/i })
    expect(finish).toBeDisabled()

    await user.type(screen.getByLabelText('КПД за день'), REPORT)

    expect(finish).toBeEnabled()
  })

  it('should_send_the_report_when_finishing_the_day', async () => {
    let sent: unknown
    stubApi({ screen: 'open', shift: shift() }, (_url, body) => {
      sent = body
    })
    renderWithProviders(<WorkdayCard />)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: /завершить день/i }))

    await waitFor(() => expect(sent).toEqual({ report: REPORT }))
  })

  // Автозакрытие ставит уход, но отчёт оставляет пустым, и бот наутро просит
  // КПД. Сайт обязан дать его оставить, а не показывать «день отмечен».
  it('should_still_accept_the_report_after_an_automatic_close', async () => {
    stubApi({
      screen: 'awaiting_report',
      shift: shift({ workDate: '2026-08-25', checkoutTime: '23:59' }),
    })
    renderWithProviders(<WorkdayCard />)

    expect(
      await screen.findByRole('button', { name: /оставить кпд/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/закрылась\s+автоматически/i)).toBeInTheDocument()
  })

  it('should_not_offer_a_second_check_in_once_the_day_is_done', async () => {
    stubApi({
      screen: 'done',
      shift: shift({ checkoutTime: '18:15', hasReport: true }),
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

  it('should_surface_a_server_refusal_instead_of_failing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === 'POST'
          ? jsonResponse({ message: 'Ваш доступ отключён.' }, 403)
          : jsonResponse({ screen: 'checkin', shift: null }),
      ),
    )
    renderWithProviders(<WorkdayCard />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /отметить приход/i }))

    expect(await screen.findByText(/Ваш доступ отключён/i)).toBeInTheDocument()
  })
})
