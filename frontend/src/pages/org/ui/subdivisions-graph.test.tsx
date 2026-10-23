import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SubdivisionsGraph } from './subdivisions-graph'

const access = vi.hoisted(() => ({ manage: true }))
vi.mock('@/entities/session', () => ({
  useHasPermission: (right: string) => right === 'configuration.manage' && access.manage,
}))
const rows = [
  { id: 1, category: 'subdivision', value: 'Аламудунский район', regionId: 1, region: { id: 1, name: 'Чуйская область' } },
  { id: 3, category: 'position', value: 'Инспектор', regionId: null },
]
function stub() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('subdivision-regions') ? [{ id: 1, name: 'Чуйская область' }] : rows))))
}
afterEach(() => vi.unstubAllGlobals())

describe('subdivision graph', () => {
  it('renders the same configuration records as parent and child graph nodes', async () => {
    access.manage = true
    stub()
    renderWithProviders(<SubdivisionsGraph />)
    const graph = await screen.findByRole('tree', { name: 'Граф подразделений' })
    expect(graph.closest('.org-tree-viewport')).toHaveAttribute('data-layout', 'canvas')
    const parent = within(graph).getByRole('treeitem', { name: 'Чуйская область' })
    expect(within(parent).getByRole('treeitem', { name: 'Аламудунский район' })).toBeInTheDocument()
    expect(within(graph).queryByText('Инспектор')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Редактировать в конфигурации' })).toHaveAttribute('href', '/configuration?subdivisions=1')
    fireEvent.click(within(parent).getByRole('button', { name: 'Свернуть «Чуйская область»' }))
    expect(within(graph).queryByRole('treeitem', { name: 'Аламудунский район' })).not.toBeInTheDocument()
  })

  it('keeps viewing separate from configuration permissions', async () => {
    access.manage = false
    stub()
    renderWithProviders(<SubdivisionsGraph />)
    expect(await screen.findByRole('tree', { name: 'Граф подразделений' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Редактировать в конфигурации' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Добавить|Изменить|Удалить/ })).not.toBeInTheDocument()
  })
})
