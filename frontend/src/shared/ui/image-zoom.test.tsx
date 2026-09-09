import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ImageZoom } from './image-zoom'
import { UserAvatar } from './user-avatar'

describe('ImageZoom', () => {
  it('should_open_the_picture_large_on_click', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ImageZoom src="blob:photo" label="Фото: Иван Иванов">
        <img src="blob:photo" alt="" aria-hidden className="size-8" />
      </ImageZoom>,
    )

    await user.click(screen.getByRole('button', { name: 'Фото: Иван Иванов' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Фото: Иван Иванов')
  })

  // Тот же адрес, что и у миниатюры: второго запроса нет, и человек, который
  // уже видит картинку, не ждёт её повторной загрузки.
  it('should_reuse_the_thumbnail_source', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ImageZoom src="blob:photo" label="Фото">
        <img src="blob:photo" alt="" aria-hidden />
      </ImageZoom>,
    )

    await user.click(screen.getByRole('button', { name: 'Фото' }))

    const shown = screen
      .getAllByRole('img')
      .filter((image) => image.getAttribute('aria-hidden') === null)
    expect(shown[0]).toHaveAttribute('src', 'blob:photo')
  })
})

describe('UserAvatar', () => {
  // Аватар лежит внутри строк-кнопок и ссылок: вложенная кнопка сломала бы и
  // разметку, и собственное действие строки.
  it('should_not_be_clickable_unless_asked', () => {
    renderWithProviders(<UserAvatar name="Иван Иванов" src="blob:photo" />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('should_open_the_photo_when_zoomable', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <UserAvatar name="Иван Иванов" src="blob:photo" zoomable />,
    )

    await user.click(screen.getByRole('button', { name: /Иван Иванов/ }))

    expect(await screen.findByRole('dialog')).toHaveTextContent('Иван Иванов')
  })

  // Разглядывать в инициалах нечего, а кнопка вокруг них обещала бы фото,
  // которого нет.
  it('should_stay_plain_initials_without_a_photo', () => {
    renderWithProviders(<UserAvatar name="Иван Иванов" zoomable />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('ИИ')).toBeInTheDocument()
  })
})
