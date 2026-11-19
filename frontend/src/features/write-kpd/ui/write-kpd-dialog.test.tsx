import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { Button } from '@/shared/ui'
import { WriteKpdDialog } from './write-kpd-dialog'

/**
 * Здесь редактор НАСТОЯЩИЙ, без подмены на `textarea`.
 *
 * Проверяется ровно то, ради чего диалог и появился: поле готово принимать
 * текст сразу, без лишнего клика. Ввод через ProseMirror в jsdom не проходит —
 * это ограничение среды, поэтому набор текста и отправка проверяются в тестах
 * карточки, где редактор подменён.
 */
const today = {
  day: '2026-09-09',
  report: null,
  reportFormat: 'text' as const,
  editedByAdmin: false,
  mode: 'text' as const,
}

describe('WriteKpdDialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_put_the_cursor_in_the_field_right_away', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <WriteKpdDialog today={today} trigger={<Button>Написать КПД</Button>} />,
    )

    await user.click(screen.getByRole('button', { name: 'Написать КПД' }))

    const field = await screen.findByLabelText('КПД за день')
    await waitFor(() => expect(field).toHaveFocus())
  })

  // Черновик не должен переживать отмену: иначе в следующий раз человек увидит
  // текст, от которого только что отказался.
  it('should_forget_an_abandoned_draft', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <WriteKpdDialog today={today} trigger={<Button>Написать КПД</Button>} />,
    )

    await user.click(screen.getByRole('button', { name: 'Написать КПД' }))
    await screen.findByLabelText('КПД за день')
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: 'Написать КПД' }))

    expect(await screen.findByLabelText('КПД за день')).toHaveTextContent('')
  })
})
