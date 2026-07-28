import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PasswordInput } from './password-input'

describe('PasswordInput', () => {
  it('should_mask_the_value_by_default_and_reveal_it_on_toggle', async () => {
    render(<PasswordInput aria-label="Пароль" defaultValue="secret" />)
    const input = screen.getByLabelText('Пароль')

    expect(input).toHaveAttribute('type', 'password')

    await userEvent.click(
      screen.getByRole('button', { name: 'Показать пароль' }),
    )
    expect(input).toHaveAttribute('type', 'text')

    await userEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('should_not_submit_the_form_when_the_toggle_is_clicked', async () => {
    let submitted = false
    render(
      <form onSubmit={() => (submitted = true)}>
        <PasswordInput aria-label="Пароль" />
      </form>,
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Показать пароль' }),
    )
    expect(submitted).toBe(false)
  })
})
