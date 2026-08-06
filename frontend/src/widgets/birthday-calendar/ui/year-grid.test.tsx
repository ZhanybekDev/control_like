import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { YearGrid } from './year-grid'

const MONTHS_IN_YEAR = 12

function renderYear({
  year = 2026,
  counts = new Array<number>(MONTHS_IN_YEAR).fill(0),
  daysWithEvents = Array.from(
    { length: MONTHS_IN_YEAR },
    () => new Set<number>(),
  ),
  onSelectMonth = vi.fn(),
  onPrevYear = vi.fn(),
  onNextYear = vi.fn(),
} = {}) {
  return renderWithProviders(
    <YearGrid
      year={year}
      today={{ year: 2026, month: 7, day: 16 }}
      counts={counts}
      daysWithEvents={daysWithEvents}
      onPrevYear={onPrevYear}
      onNextYear={onNextYear}
      onSelectMonth={onSelectMonth}
    />,
  )
}

describe('YearGrid', () => {
  it('should_render_exactly_twelve_months', () => {
    renderYear()

    expect(screen.getByText('Январь')).toBeInTheDocument()
    expect(screen.getByText('Декабрь')).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: /дней рождения:/ }),
    ).toHaveLength(MONTHS_IN_YEAR)
  })

  it('should_show_the_per_month_counts', () => {
    const counts = new Array<number>(MONTHS_IN_YEAR).fill(0)
    counts[2] = 3

    renderYear({ counts })

    expect(
      screen.getByRole('button', { name: 'Март 2026, дней рождения: 3' }),
    ).toBeInTheDocument()
  })

  it('should_report_the_clicked_month_index', async () => {
    const onSelectMonth = vi.fn()
    renderYear({ onSelectMonth })

    await userEvent.click(
      screen.getByRole('button', { name: /^Август 2026/ }),
    )

    expect(onSelectMonth).toHaveBeenCalledWith(8)
  })

  it('should_change_the_year_from_the_navigation', async () => {
    const onPrevYear = vi.fn()
    const onNextYear = vi.fn()
    renderYear({ onPrevYear, onNextYear })

    await userEvent.click(screen.getByRole('button', { name: 'Предыдущий год' }))
    await userEvent.click(screen.getByRole('button', { name: 'Следующий год' }))

    expect(onPrevYear).toHaveBeenCalledOnce()
    expect(onNextYear).toHaveBeenCalledOnce()
  })

  // Аватары здесь не рендерятся намеренно: иначе вид «Год» потянул бы фото
  // всех сотрудников одним экраном.
  it('should_not_render_any_avatar_images', () => {
    const daysWithEvents = Array.from(
      { length: MONTHS_IN_YEAR },
      () => new Set<number>(),
    )
    daysWithEvents[0].add(10)

    const { container } = renderYear({ daysWithEvents })

    expect(container.querySelectorAll('img')).toHaveLength(0)
  })
})
