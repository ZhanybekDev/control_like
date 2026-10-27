import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { OrgHolder, OrgNode } from '@/entities/org'
import { KpdTree } from './kpd-tree'

const holder = (id: number, fullName: string): OrgHolder => ({
  id,
  fullName,
  username: null,
  pssiName: 'Бишкек',
  isActive: true,
  hasAvatar: false,
  updatedAt: '2026-09-01T00:00:00.000Z',
  roleName: null,
})

const position = (
  id: number,
  parentId: number | null,
  title: string,
  childCount: number,
  holder: OrgHolder | null,
): OrgNode => ({ id, parentId, title, pssiName: 'Бишкек', childCount, holder })

/** Директор → Зам → Специалист: три уровня, по одному узлу на каждом. */
const DIRECTOR = position(1, null, 'Директор', 1, holder(10, 'Директор Д.'))
const DEPUTY = position(2, 1, 'Заместитель', 1, holder(20, 'Зам З.'))
const SPECIALIST = position(3, 2, 'Специалист', 0, holder(30, 'Спец С.'))

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = String(url)
      if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture())
      if (path.includes('/org/metrics')) return jsonResponse([])
      if (path.endsWith('/org/children')) return jsonResponse([DIRECTOR])
      if (path.includes('/org/children?parentId=1'))
        return jsonResponse([DEPUTY])
      if (path.includes('/org/children?parentId=2')) {
        return jsonResponse([SPECIALIST])
      }
      return jsonResponse([])
    }),
  )
}

const renderTree = () =>
  renderWithProviders(
    <ToastProvider>
      <KpdTree month="2026-09" />
    </ToastProvider>,
  )

const item = (name: string): HTMLElement =>
  screen.getByRole('treeitem', { name })

// These cases exercise branch clicks. Automatic hover + focus schedule two
// Radix open timers; the replaced one can outlive a collapsed branch in jsdom.
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('KpdTree', () => {
  // Свёрнутый директор уносит с собой всю ветку. Внуки при этом по-прежнему
  // числятся раскрытыми, и их запросы живы — но узлы без родителя в списке
  // дерево считает корнями, и вместо трёх уровней получался один плоский
  // столбец из директора и внуков.
  it('should_hide_the_whole_branch_when_its_root_is_collapsed', async () => {
    const user = userEvent.setup({ skipHover: true })
    stubApi()
    renderTree()

    await user.click(await screen.findByText('Директор Д.'))
    await user.click(await screen.findByText('Зам З.'))
    expect(await screen.findByText('Спец С.')).toBeInTheDocument()

    await user.click(screen.getByText('Директор Д.'))

    const tree = screen.getByRole('tree')
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(1)
    expect(item('Директор')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Спец С.')).not.toBeInTheDocument()
  })

  // Кольцо в данных (прямой UPDATE мимо приложения): обход от корней обязан
  // остановиться сам. Без отметки посещённых очередь гоняет A, B, A, B… и
  // вкладка виснет — защита дерева стоит дальше по конвейеру и не успевает.
  it('should_survive_a_ring_in_the_data', async () => {
    const user = userEvent.setup({ skipHover: true })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = String(url)
        if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture())
        if (path.includes('/org/metrics')) return jsonResponse([])
        if (path.endsWith('/org/children')) return jsonResponse([DIRECTOR])
        if (path.includes('/org/children?parentId=1')) {
          return jsonResponse([DEPUTY])
        }
        // Заместитель «подчиняет» себе директора — кольцо 1 → 2 → 1.
        if (path.includes('/org/children?parentId=2')) {
          return jsonResponse([
            position(1, 2, 'Директор', 1, holder(10, 'Директор Д.')),
          ])
        }
        return jsonResponse([])
      }),
    )
    renderTree()

    await user.click(await screen.findByText('Директор Д.'))
    await user.click(await screen.findByText('Зам З.'))

    const tree = screen.getByRole('tree')
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(2)
    expect(screen.getAllByText('Директор Д.')).toHaveLength(1)
  })

  // Раскрытие внуков переживает сворачивание: раскрыл директора обратно —
  // и видно всё, что было открыто под ним, как в остальных видах.
  it('should_restore_the_open_grandchildren_when_the_root_is_reopened', async () => {
    const user = userEvent.setup({ skipHover: true })
    stubApi()
    renderTree()

    await user.click(await screen.findByText('Директор Д.'))
    await user.click(await screen.findByText('Зам З.'))
    await screen.findByText('Спец С.')

    await user.click(screen.getByText('Директор Д.'))
    await user.click(screen.getByText('Директор Д.'))

    expect(await screen.findByText('Спец С.')).toBeInTheDocument()
    expect(item('Заместитель')).toHaveAttribute('aria-expanded', 'true')
    expect(item('Заместитель')).toHaveAttribute('aria-level', '2')
    expect(item('Специалист')).toHaveAttribute('aria-level', '3')
  })
})

it('shows a secondment in both branches, with metrics, without querying virtual positions', async () => {
  const user = userEvent.setup({ skipHover: true })
  const fetcher = vi.fn(async (url: string) => {
    const path = String(url)
    if (path.endsWith('/auth/me')) return jsonResponse(sessionFixture())
    if (path.includes('/org/secondments'))
      return jsonResponse([
        {
          sourcePositionId: 1,
          targetPositionId: 2,
          positionTitle: 'Специалист',
          homePssiName: 'Свердловский',
          secondedTo: 'Центральный аппарат',
          holder: {
            ...holder(10, 'Директор Д.'),
            pssiName: 'Центральный аппарат',
          },
          metrics: { done: 1, total: 2 },
        },
      ])
    if (path.includes('/org/metrics'))
      return jsonResponse([
        {
          positionId: 1,
          own: { done: 1, total: 2 },
          subtree: { done: 1, total: 2 },
        },
        {
          positionId: 2,
          own: { done: 0, total: 0 },
          subtree: { done: 1, total: 2 },
        },
      ])
    if (path.endsWith('/org/children'))
      return jsonResponse([
        {
          ...DIRECTOR,
          childCount: 0,
          holder: { ...DIRECTOR.holder!, homePssiName: 'Свердловский' },
        },
        { ...DEPUTY, parentId: null, childCount: 0 },
      ])
    return jsonResponse([])
  })
  vi.stubGlobal('fetch', fetcher)
  renderTree()
  expect(
    await screen.findByText('Откомандирован в: Центральный аппарат'),
  ).toBeInTheDocument()
  await user.click(await screen.findByText('Зам З.'))
  await user.click(await screen.findByText('Временное место работы'))
  expect(
    await screen.findByText('Прикомандирован из: Свердловский'),
  ).toBeInTheDocument()
  expect(screen.getAllByText('Директор Д.')).toHaveLength(2)
  expect(
    fetcher.mock.calls.every(
      ([url]) => !String(url).match(/(?:parentId=|nodeIds=)-/),
    ),
  ).toBe(true)
  expect(
    fetcher.mock.calls.some(([url]) =>
      String(url).includes('includeSecondments=true'),
    ),
  ).toBe(true)
  await user.click(screen.getByText('Зам З.'))
  expect(
    screen.queryByText('Прикомандирован из: Свердловский'),
  ).not.toBeInTheDocument()
})
