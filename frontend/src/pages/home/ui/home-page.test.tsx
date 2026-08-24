import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HomePage } from './home-page'

describe('HomePage', () => {
  it('should_render_an_empty_home_page', () => {
    render(<HomePage />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Главная' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Здесь пока ничего нет.')).toBeInTheDocument()
  })
})
