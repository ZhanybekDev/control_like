import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ConfigOptionSelect } from './config-option-select'

const OPTIONS = [
  { id: 1, category: 'subdivision', value: 'Аппарат' },
  { id: 2, category: 'subdivision', value: 'Отдел' },
  { id: 3, category: 'position', value: 'Инспектор' },
]

function stubList() {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(OPTIONS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  )
}

describe('ConfigOptionSelect', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_only_the_options_for_its_category', async () => {
    stubList()
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    )

    expect(
      await screen.findByRole('option', { name: 'Аппарат' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Отдел' })).toBeInTheDocument()
    // A different category's option must not leak in.
    expect(
      screen.queryByRole('option', { name: 'Инспектор' }),
    ).not.toBeInTheDocument()
  })

  it('should_keep_a_stored_value_that_is_no_longer_in_the_list', async () => {
    stubList()
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value="Расформированный отдел"
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    )

    const select = screen.getByLabelText('Подразделение')
    expect(select).toHaveValue('Расформированный отдел')
    expect(
      await screen.findByRole('option', { name: 'Расформированный отдел' }),
    ).toBeInTheDocument()
  })
})
