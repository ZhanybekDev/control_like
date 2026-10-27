import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ConfigurationPage } from './configuration-page'

vi.mock('@/entities/session', () => ({ useHasPermission: () => true }))
afterEach(() => vi.unstubAllGlobals())

describe('configuration subdivision list', () => {
  it('should_render_its_heading', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')))
    renderWithProviders(<ConfigurationPage />)
    expect(screen.getByRole('heading', { name: 'Конфигурация' })).toBeInTheDocument()
  })

  it('keeps the editor hidden until the subdivision card is opened', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      String(url).includes('config-options') ? [
        { id: 2, category: 'subdivision', value: 'Аламудунский район', regionId: 1, region: { id: 1, name: 'Чуйская область' } },
      ] : [],
    ))))
    renderWithProviders(<ConfigurationPage />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить область' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Подразделения/ }))
    const row = await screen.findByRole('row', { name: /Аламудунский район/ })
    expect(within(row).getByRole('cell', { name: 'Чуйская область' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Добавить подразделение' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить область' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Добавить подразделение' }))
    expect(screen.getByRole('dialog', { name: 'Добавить подразделение' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.getByRole('dialog', { name: 'Подразделения' })).toBeInTheDocument()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Подразделения/ })).not.toBeInTheDocument()
  })
})
