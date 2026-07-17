import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageContainer } from './page-container'

describe('PageContainer', () => {
  it('should_render_title_as_h1_with_description_and_children', () => {
    render(
      <PageContainer title="Заголовок" description="Описание">
        <span>Контент</span>
      </PageContainer>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Заголовок' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Описание')).toBeInTheDocument()
    expect(screen.getByText('Контент')).toBeInTheDocument()
  })

  it('should_omit_the_description_when_not_provided', () => {
    render(<PageContainer title="Только заголовок" />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Только заголовок' }),
    ).toBeInTheDocument()
  })
})
