import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ConfigurationPage } from './configuration-page'

describe('ConfigurationPage', () => {
  it('should_render_its_heading', () => {
    renderWithProviders(<ConfigurationPage />)

    expect(
      screen.getByRole('heading', { name: 'Конфигурация' }),
    ).toBeInTheDocument()
  })
})
