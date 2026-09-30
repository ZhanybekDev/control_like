import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@testing-library/react'
import { CheckMark, CheckOverlay } from './check-mark'

describe('CheckMark', () => {
  it('should_draw_a_tick_a_dash_or_nothing_by_state', () => {
    const { container, rerender } = render(<CheckMark checked />)
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('lucide-check')
    rerender(<CheckMark checked="mixed" />)
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('lucide-minus')
    rerender(<CheckMark checked={false} />)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('should_be_square_for_lists_and_circle_otherwise', () => {
    const { container, rerender } = render(<CheckMark checked={false} shape="square" />)
    expect(container.firstElementChild?.className).not.toContain('rounded-full')
    rerender(<CheckMark checked={false} />)
    expect(container.firstElementChild?.className).toContain('rounded-full')
  })
})

describe('CheckOverlay', () => {
  it('should_toggle_on_click_and_report_mixed_state', async () => {
    const onToggle = vi.fn()
    render(<CheckOverlay checked="mixed" onToggle={onToggle} label="Выбрать сообщение" />)
    const box = screen.getByRole('checkbox', { name: 'Выбрать сообщение' })
    expect(box.getAttribute('aria-checked')).toBe('mixed')
    await userEvent.setup().click(box)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})
