import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SubdivisionsEditor } from './subdivisions-editor'
import type { ConfigOption, SubdivisionRegion } from '@/entities/config-option'

const access = vi.hoisted(() => ({ manage: true }))
vi.mock('@/entities/session', () => ({ useHasPermission: (right: string) => right === 'configuration.manage' && access.manage }))
let rows: ConfigOption[]
let regions: SubdivisionRegion[]
let writes: { url: string; method: string; body: unknown }[]
beforeEach(() => {
  access.manage = true
  writes = []
  regions = [{ id: 1, name: 'Чуйская область' }]
  rows = [
    { id: 1, category: 'subdivision', value: 'Аламудунский район', regionId: 1, region: regions[0] },
    { id: 3, category: 'subdivision', value: 'Центральный аппарат', regionId: null },
  ]
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => {
    const path = String(url)
    const regionRequest = path.includes('subdivision-regions')
    const method = init?.method ?? 'GET'
    if (method === 'GET') return new Response(JSON.stringify(regionRequest ? regions : rows))
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    writes.push({ url: path, method, body })
    if (method === 'DELETE') return new Response(JSON.stringify({ message: 'Область используется подразделениями' }), { status: 409 })
    if (regionRequest) {
      const region = { id: 5, name: String(body.name) }
      regions.push(region)
      return new Response(JSON.stringify(region), { status: 201 })
    }
    const id = method === 'PATCH' ? Number(path.split('/').at(-1)) : 5
    const row = { ...rows.find((item) => item.id === id), ...body, id, region: regions.find((region) => region.id === body.regionId) ?? null } as ConfigOption
    if (method === 'PATCH') rows = rows.map((item) => item.id === id ? row : item)
    else rows.push(row)
    return new Response(JSON.stringify(row), { status: 201 })
  }))
})
afterEach(() => vi.unstubAllGlobals())

describe('fixed regions and PSSI details', () => {
  it('finds PSSI by its region without offering region management', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SubdivisionsEditor />)
    await screen.findByText('Аламудунский район')
    await user.type(screen.getByLabelText('Поиск по подразделению или области'), 'чуйская')
    expect(screen.getByText('Аламудунский район')).toBeInTheDocument()
    expect(screen.queryByText('Центральный аппарат')).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Чуйская область' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить область' })).not.toBeInTheDocument()
  })
  it('creates PSSI with regionId from regions, never another PSSI as its parent', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SubdivisionsEditor />)
    await screen.findByText('Аламудунский район')
    await user.click(screen.getByRole('button', { name: 'Добавить подразделение' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Район', { exact: true }), 'Сокулукский район')
    await user.click(within(dialog).getByRole('combobox', { name: 'Область' }))
    expect(screen.queryByRole('option', { name: 'Аламудунский район' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Чуйская область' }))
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Сокулукский район')).toBeInTheDocument()
    expect(writes).toContainEqual({ url: '/api/config-options', method: 'POST', body: { category: 'subdivision', value: 'Сокулукский район', regionId: 1, postalIndex: null, email: null, address: null } })
  })
  it('moves an existing PSSI to another area in the same row and never leaves it without one', async () => {
    // Область у ПССИ обязательна (CHK_config_option_region): снять её нельзя,
    // можно только перенести ПССИ в другую.
    regions.push({ id: 2, name: 'Таласская область' })
    const user = userEvent.setup()
    renderWithProviders(<SubdivisionsEditor />)
    await user.click(await screen.findByRole('button', { name: 'Изменить «Аламудунский район»' }))
    await user.click(screen.getByRole('combobox', { name: 'Область' }))
    expect(screen.queryByRole('option', { name: 'Без области' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Таласская область' }))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(writes).toContainEqual({ url: '/api/config-options/1', method: 'PATCH', body: { value: 'Аламудунский район', regionId: 2, postalIndex: null, email: null, address: null } })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ id: 1, value: 'Аламудунский район', regionId: 2 })
  })
  it('edits subdivision contacts and displays its current head', async () => {
    rows[0] = { ...rows[0], postalIndex: '720000', email: 'pssi@example.com', address: 'Бишкек', currentHead: { id: 12, fullName: 'Тестовый Руководитель', position: 'Руководитель' } }
    const user = userEvent.setup()
    renderWithProviders(<SubdivisionsEditor />)
    expect(await screen.findByText('Тестовый Руководитель')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Изменить «Аламудунский район»' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByLabelText('Индекс')).toHaveValue('720000')
    expect(dialog.getByText('Тестовый Руководитель · Руководитель')).toBeInTheDocument()
    await user.clear(dialog.getByLabelText('Точный адрес'))
    await user.type(dialog.getByLabelText('Точный адрес'), 'Новый адрес')
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))
    expect(writes).toContainEqual({ url: '/api/config-options/1', method: 'PATCH', body: { value: 'Аламудунский район', regionId: 1, postalIndex: '720000', email: 'pssi@example.com', address: 'Новый адрес' } })
    expect(writes.every((write) => !write.url.includes('subdivision-regions'))).toBe(true)
  })
  it('shows a subdivision removal refusal and keeps its row', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SubdivisionsEditor />)
    await user.click(await screen.findByRole('button', { name: 'Удалить «Аламудунский район»' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Область используется')
    expect(screen.getByRole('cell', { name: 'Аламудунский район', hidden: true })).toBeInTheDocument()
  })
  it('allows reading without granting configuration actions', async () => {
    access.manage = false
    renderWithProviders(<SubdivisionsEditor />)
    expect(await screen.findByText('Аламудунский район')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Добавить|Изменить|Удалить/ })).not.toBeInTheDocument()
  })
})
