import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatMonthValue } from '@/shared/lib'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ToastProvider, currentMonthValue } from '@/shared/ui'
import type { OrgNode } from '@/entities/org'
import { OrgPage } from './org-page'

const DIRECTOR: OrgNode = {
  id: 1,
  parentId: null,
  title: 'Директор',
  pssiName: 'Бишкек',
  childCount: 0,
  holder: {
    id: 10,
    fullName: 'Айгуль Курманалиева',
    username: null,
    pssiName: 'Бишкек',
    isActive: true,
    hasAvatar: false,
    updatedAt: '2026-09-01T00:00:00.000Z',
    roleName: null,
  },
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Права решают, из чего человеку выбирать; данные у всех видов одни и те же. */
function stubApi(permissions: string[] = []): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string) => {
    const path = String(url)
    if (path.endsWith('/auth/me')) {
      return jsonResponse(sessionFixture({ permissions }))
    }
    if (path.includes('/org/secondments')) return jsonResponse([])
    if (path.includes('/org/metrics')) return jsonResponse([])
    if (path.includes('/org/unplaced')) return jsonResponse([])
    if (path.includes('/org/')) return jsonResponse([DIRECTOR])
    return jsonResponse([])
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const picker = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name })

// Тосты даёт корень приложения: без них КПД падает на первом же рендере —
// «Оповестить» отчитывается именно ими.
const renderPage = (route: string) =>
  renderWithProviders(
    <ToastProvider>
      <OrgPage />
    </ToastProvider>,
    { route },
  )

describe('OrgPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // Выбирать не из чего: сотруднику без прав доступен один вид, и кнопка
  // предлагала бы ему ровно то, на что он и так смотрит.
  it('should_hide_the_picker_when_there_is_only_one_view', async () => {
    stubApi()
    renderPage('/org')

    expect(
      await screen.findByRole('tree', { name: 'Оргструктура' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Что показать' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Структура' }),
    ).not.toBeInTheDocument()
  })

  // Ссылкой на вид делятся, и открыться она обязана тем, чем названа.
  it('should_open_the_view_named_in_the_address', async () => {
    stubApi(['org.view'])
    renderPage('/org?view=kpd')

    expect(
      await screen.findByRole('tree', { name: 'КПД по оргструктуре' }),
    ).toBeInTheDocument()
    expect(await picker('КПД')).toBeInTheDocument()
  })

  // Право сняли, а ссылка осталась — показываем структуру, а не пустой экран:
  // на поломку это похоже больше, чем на отказ в доступе.
  it('should_fall_back_to_the_structure_when_the_view_is_not_allowed', async () => {
    stubApi()
    renderPage('/org?view=kpd')

    expect(
      await screen.findByRole('tree', { name: 'Оргструктура' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('tree', { name: 'КПД по оргструктуре' }),
    ).not.toBeInTheDocument()
  })

  it('should_switch_the_view_from_the_sheet', async () => {
    const user = userEvent.setup()
    stubApi(['org.view'])
    renderPage('/org')

    await user.click(await picker('Структура'))

    const sheet = await screen.findByRole('dialog', { name: 'Что показать' })
    await user.click(within(sheet).getByRole('button', { name: /^КПД/ }))

    expect(
      await screen.findByRole('tree', { name: 'КПД по оргструктуре' }),
    ).toBeInTheDocument()
    // Панель закрывается сама: выбор применён, подтверждать нечего.
    expect(
      screen.queryByRole('dialog', { name: 'Что показать' }),
    ).not.toBeInTheDocument()
  })

  // Месяц — настройка страницы, а не дерева, и стоит он в заголовке одной
  // строкой с выбором вида (замечание владельца: отдельная строка над деревом
  // читалась как второй заголовок). У структуры месяца нет — нечего выбирать.
  it('should_keep_the_month_next_to_the_view_picker_in_the_header', async () => {
    const user = userEvent.setup()
    stubApi(['org.view'])
    renderPage('/org?view=kpd')

    const monthLabel = formatMonthValue(currentMonthValue(), 'ru')
    const month = await picker(monthLabel)
    const view = await picker('КПД')
    expect(month.parentElement).toBe(view.parentElement)

    await user.click(view)
    const sheet = await screen.findByRole('dialog', { name: 'Что показать' })
    await user.click(within(sheet).getByRole('button', { name: /^Структура/ }))

    expect(
      await screen.findByRole('tree', { name: 'Оргструктура' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: monthLabel }),
    ).not.toBeInTheDocument()
  })

  // Отдельного вида «Кадры» нет: право на оргструктуру открывает правку в
  // той же структуре — действия на карточке и кнопку «Добавить должность».
  it('should_let_whoever_manages_the_org_edit_the_structure_in_place', async () => {
    stubApi(['org.manage'])
    renderPage('/org')

    // Меню — на карточке человека, и названо оно его именем.
    expect(await picker('Действия: Айгуль Курманалиева')).toBeInTheDocument()
    expect(await picker('Добавить должность')).toBeInTheDocument()
    // Вид по-прежнему один, и выбирать не из чего.
    expect(
      screen.queryByRole('button', { name: 'Структура' }),
    ).not.toBeInTheDocument()
  })

  // Без права структура только смотрится: ни меню на карточке, ни кнопки.
  it('should_leave_the_structure_read_only_without_the_permission', async () => {
    stubApi()
    renderPage('/org')

    expect(
      await screen.findByRole('tree', { name: 'Оргструктура' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Действия: Айгуль Курманалиева' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Добавить должность' }),
    ).not.toBeInTheDocument()
  })
})
