import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SidebarContent } from './sidebar-content'

// Links shown to every authenticated user.
const NAV_LABELS = ['Главная', 'Задания', 'О программе']
// Links only admins see.
const ADMIN_LABELS = [
  'Пользователи',
  'Мониторинг',
  'Виральные видео',
  'Конфигурация',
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

    for (const label of ADMIN_LABELS) {
      expect(
        screen.queryByRole('link', { name: label }),
      ).not.toBeInTheDocument()
    }
  })

  it('should_show_admin_only_links_to_admins', async () => {
    stubSession('admin')
    renderWithProviders(<SidebarContent />)

    // Wait for the session, then every admin link is present.
    expect(
      await screen.findByRole('link', { name: 'Конфигурация' }),
    ).toBeInTheDocument()
    for (const label of ADMIN_LABELS) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('should_mark_only_the_current_route_as_active', () => {
    // MemoryRouter defaults to '/', so "Главная" is the active page.
    renderWithProviders(<SidebarContent />)

    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Задания' })).not.toHaveAttribute(
      'aria-current',
    )
  })
})
