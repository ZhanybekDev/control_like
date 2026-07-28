import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SidebarContent } from './sidebar-content'

// Links shown to every authenticated user (admin-only links are covered
// separately below).
const NAV_LABELS = [
  'Главная',
  'Пользователи',
  'Мониторинг',
  'Виральные видео',
  'Задания',
  'О программе',
]

function stubSession(role: 'admin' | 'user') {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 1,
            username: 'u',
            role,
            mustChangePassword: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    ),
  )
}

describe('SidebarContent', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_render_a_link_for_every_nav_item', () => {
    renderWithProviders(<SidebarContent />)

    for (const label of NAV_LABELS) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('should_hide_admin_only_links_from_regular_users', () => {
    renderWithProviders(<SidebarContent />)

    expect(
      screen.queryByRole('link', { name: 'Конфигурация' }),
    ).not.toBeInTheDocument()
  })

  it('should_show_admin_only_links_to_admins', async () => {
    stubSession('admin')
    renderWithProviders(<SidebarContent />)

    expect(
      await screen.findByRole('link', { name: 'Конфигурация' }),
    ).toBeInTheDocument()
  })

  it('should_mark_only_the_current_route_as_active', () => {
    // MemoryRouter defaults to '/', so "Главная" is the active page.
    renderWithProviders(<SidebarContent />)

    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      screen.getByRole('link', { name: 'Пользователи' }),
    ).not.toHaveAttribute('aria-current')
  })
})
