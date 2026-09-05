import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ActivityPage } from './activity-page'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('ActivityPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // Право решает, что человек увидит: полный раздел или только свой КПД.
  function stubApi(permissions: string[] = ['attendance.view']): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(async (url: string) => {
      const path = String(url)
      if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture({ permissions }))
      if (path.includes('/attendance/me/days')) return jsonResponse({ days: [] })
      if (path.includes('/activity/days')) return jsonResponse({ days: [] })
      return jsonResponse({ month: '2026-08', rows: [] })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('should_be_titled_kpd_because_that_is_what_the_section_is_about', async () => {
    stubApi()
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('heading', { name: 'КПД' }),
    ).toBeInTheDocument()
  })

  // Месяц живёт в оболочке и доходит до содержимого вкладки: иначе вкладка тянула бы
  // данные не за тот период, а человек не понял бы, почему цифры не сходятся с
  // выбором в шапке.
  it('should_pass_the_month_from_the_header_down_into_the_tab', async () => {
    const fetchMock = stubApi()
    renderWithProviders(<ActivityPage />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some((call) =>
          /\/attendance\/activity\/days\?month=\d{4}-\d{2}/.test(String(call[0])),
        ),
      ).toBe(true),
    )
  })

  // Тот, кто видит чужие отчёты, — такой же сотрудник и так же отмечает день.
  // Без своей вкладки кнопка «Завершить день» с Главной приводила его в общую
  // ленту, где писать негде, и единственным способом сдать КПД оставался бот.
  it('should_give_its_own_kpd_tab_even_to_someone_who_sees_everyone', async () => {
    stubApi(['attendance.view'])
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('tab', { name: 'Мой КПД' }),
    ).toBeInTheDocument()
  })

  // Карточка рабочего дня ведёт сюда ссылкой `?tab=mine`, и раздел обязан
  // открыться сразу на ней — иначе человек снова окажется в чужой ленте.
  it('should_open_the_tab_named_in_the_address', async () => {
    stubApi(['attendance.view'])
    renderWithProviders(<ActivityPage />, { route: '/activity?tab=mine' })

    expect(
      await screen.findByRole('tab', { name: 'Мой КПД', selected: true }),
    ).toBeInTheDocument()
  })

  // Раздел открывается на ленте: ежедневный вопрос задают чаще месячного.
  it('should_open_on_the_day_feed_because_that_is_the_daily_question', async () => {
    stubApi()
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('tab', { name: 'По дням', selected: true }),
    ).toBeInTheDocument()
  })

  /**
   * Раздел открыт всем, но данные разные. Без права человек не должен увидеть
   * ни вкладок, ни намёка на существование чужих отчётов.
   */
  it('should_show_only_my_own_kpd_to_an_employee_without_the_permission', async () => {
    stubApi([])
    renderWithProviders(<ActivityPage />)

    expect(
      await screen.findByRole('heading', { name: 'КПД' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('tab')).not.toBeInTheDocument(),
    )
    expect(screen.queryByText(/Сводка за месяц/)).not.toBeInTheDocument()
  })

  it('should_ask_only_the_personal_routes_for_an_employee_without_the_permission', async () => {
    const fetchMock = stubApi([])
    renderWithProviders(<ActivityPage />)

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some((call) =>
          String(call[0]).includes('/attendance/me/days'),
        ),
      ).toBe(true),
    )
    // Ни одного обращения к админским маршрутам: там чужие данные.
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes('/attendance/activity'),
      ),
    ).toBe(false)
  })
})
