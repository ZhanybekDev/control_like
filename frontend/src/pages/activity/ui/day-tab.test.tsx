import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { DayReport, DaySlot } from '../api/activity-api'
import { DayTab } from './day-tab'

const slot = (overrides: Partial<DaySlot>): DaySlot => ({
  date: '2026-08-27',
  reports: 0,
  checkins: 0,
  absent: 0,
  isWeekend: false,
  ...overrides,
})

const emptyReport = (day: string): DayReport => ({
  day,
  entries: [],
  withoutReport: [],
  absent: [],
})

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Дни отдаются один раз, лента — по запрошенному дню. */
function stubApi(days: DaySlot[], reports: Record<string, DayReport>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const target = String(url)
      if (target.includes('/activity/days')) return jsonResponse({ days })
      const day = /day=([\d-]+)/.exec(target)?.[1] ?? ''
      return jsonResponse(reports[day] ?? emptyReport(day))
    }),
  )
}

describe('DayTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // Список отсортирован свежими вверх, и открывать раздел нужно на том дне, про
  // который спрашивают чаще всего, — на последнем.
  it('should_open_the_freshest_day_without_being_asked', async () => {
    stubApi(
      [slot({ date: '2026-08-27' }), slot({ date: '2026-08-26' })],
      {
        '2026-08-27': {
          ...emptyReport('2026-08-27'),
          entries: [
            {
              shiftId: 1,
              accountId: 7,
              fullName: 'Иван Иванов',
              pssiName: 'Центральный аппарат',
              checkinTime: '09:02',
              checkoutTime: '18:14',
              duration: '8 ч 12 мин',
              isOpen: false,
              flags: [],
              flagsTitle: '',
              report: 'Разобрал заявки по контрактам',
              reportFormat: 'text' as const,
            },
          ],
        },
      },
    )
    renderWithProviders(<DayTab month="2026-08" />)

    expect(
      await screen.findByText('Разобрал заявки по контрактам'),
    ).toBeInTheDocument()
  })

  it('should_load_the_day_the_user_clicked', async () => {
    stubApi([slot({ date: '2026-08-27' }), slot({ date: '2026-08-26' })], {
      '2026-08-26': {
        ...emptyReport('2026-08-26'),
        entries: [
          {
            shiftId: 2,
            accountId: 8,
            fullName: 'Айгуль Токтосунова',
            pssiName: 'ПССИ Ош',
            checkinTime: '09:40',
            checkoutTime: '18:00',
            duration: '8 ч 20 мин',
            isOpen: false,
            flags: [],
            flagsTitle: '',
            report: 'Готовила отчёт по договорам',
            reportFormat: 'text' as const,
          },
        ],
      },
    })
    renderWithProviders(<DayTab month="2026-08" />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /26\.08\.2026/ }))

    expect(
      await screen.findByText('Готовила отчёт по договорам'),
    ).toBeInTheDocument()
  })

  // Выбранный день из прошлого месяца в новом не существует. Держать его в состоянии
  // значило бы показывать ленту дня, которого нет в списке слева.
  it('should_drop_a_day_that_the_new_month_does_not_contain', async () => {
    stubApi([slot({ date: '2026-08-27' }), slot({ date: '2026-08-26' })], {})
    const { rerender } = renderWithProviders(<DayTab month="2026-08" />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /26\.08\.2026/ }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /26\.08\.2026/ }),
      ).toHaveAttribute('aria-current', 'true'),
    )

    stubApi([slot({ date: '2026-07-31' })], {})
    rerender(<DayTab month="2026-07" />)

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /31\.07\.2026/ }),
      ).toHaveAttribute('aria-current', 'true'),
    )
  })

  // Пока список дней в пути, выбирать не из чего — требовать выбора нельзя.
  it('should_not_ask_to_pick_a_day_while_the_days_are_still_loading', async () => {
    // Заглушка вместо null: присваивание внутри executor'а компилятору не видно, и
    // с `| null` он сужает тип до never, а вызвать never нельзя.
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await held
        return jsonResponse({ days: [] })
      }),
    )
    renderWithProviders(<DayTab month="2026-08" />)

    await waitFor(() =>
      expect(screen.getAllByText(/Загружаю дни…/)).toHaveLength(2),
    )
    expect(screen.queryByText(/Выберите день слева/)).not.toBeInTheDocument()
    release()
  })

  // Состояния у колонок общие. Правая не должна предлагать выбрать день, когда
  // выбирать не из чего: раньше она звала выбирать и при пустом месяце, и при
  // отказе загрузки — то есть ровно там, где это невозможно.
  it('should_explain_an_empty_month_in_both_columns', async () => {
    stubApi([], {})
    renderWithProviders(<DayTab month="2026-09" />)

    expect(
      await screen.findByText(/ещё не было ни одного дня/i),
    ).toBeInTheDocument()
    expect(await screen.findByText(/не было рабочих дней/i)).toBeInTheDocument()
    expect(screen.queryByText(/Выберите день слева/i)).not.toBeInTheDocument()
  })

  it('should_surface_a_failed_day_list_in_both_columns', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    )
    renderWithProviders(<DayTab month="2026-08" />)

    await waitFor(() =>
      expect(screen.getAllByText(/Не удалось загрузить дни/i)).toHaveLength(2),
    )
    expect(screen.queryByText(/Выберите день слева/i)).not.toBeInTheDocument()
  })
})
