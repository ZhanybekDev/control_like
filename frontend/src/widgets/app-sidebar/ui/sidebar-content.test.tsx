import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SidebarContent } from './sidebar-content'

const NAV_LABELS = [
  'Главная',
  'Пользователи',
  'Мониторинг',
  'Виральные видео',
  'Задания',
  'О программе',
]

describe('SidebarContent', () => {
  it('should_render_a_link_for_every_nav_item', () => {
    renderWithProviders(<SidebarContent />)

    for (const label of NAV_LABELS) {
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
    expect(
      screen.getByRole('link', { name: 'Пользователи' }),
    ).not.toHaveAttribute('aria-current')
  })
})
