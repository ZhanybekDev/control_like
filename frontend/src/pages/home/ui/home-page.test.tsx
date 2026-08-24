import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { HomePage } from './home-page'

describe('HomePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_render_the_birthday_carousel', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    )

    renderWithProviders(<HomePage />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Главная' }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('region', { name: 'Дни рождения коллег' }),
    ).toBeInTheDocument()
  })
})
