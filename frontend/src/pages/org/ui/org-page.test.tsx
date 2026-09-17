import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { OrgNode } from '@/entities/org'
import { OrgPage } from './org-page'

const DIRECTOR: OrgNode = {
  id: 1,
  parentId: null,
  title: 'Директор',
  pssiName: 'Бишкек',
  childCount: 0,
  holders: [
    {
      id: 10,
      fullName: 'Айгуль Курманалиева',
      username: null,
      pssiName: 'Бишкек',
      isActive: true,
      hasAvatar: false,
      updatedAt: '2026-09-01T00:00:00.000Z',
      roleName: null,
    },
  ],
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

  // Кадры от структуры отличает не заголовок дерева, а действие на карточке:
  // переподчинить должность можно только здесь.
  it('should_give_the_hr_view_its_node_actions', async () => {
    const user = userEvent.setup()
    stubApi(['org.manage'])
    renderPage('/org')

    await user.click(await picker('Структура'))
    const sheet = await screen.findByRole('dialog', { name: 'Что показать' })
    await user.click(within(sheet).getByRole('button', { name: /^Кадры/ }))

    // Меню — на карточке человека, и названо оно его именем.
    expect(await picker('Действия: Айгуль Курманалиева')).toBeInTheDocument()
    expect(await picker('Добавить должность')).toBeInTheDocument()
  })
})
