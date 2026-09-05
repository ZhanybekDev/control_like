import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AvatarCropDialog } from './avatar-crop-dialog'

// jsdom не декодирует картинки: Image никогда не выстрелит onload сам, а
// canvas.toBlob не реализован. Подменяем оба — проверяется поведение диалога,
// а не движок браузера.
function stubImageDecoding(width: number, height: number): void {
  class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    width = width
    height = height
    #src = ''
    set src(value: string) {
      this.#src = value
      setTimeout(() => this.onload?.(), 0)
    }
    get src(): string {
      return this.#src
    }
  }
  vi.stubGlobal('Image', FakeImage)
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => 'blob:fake',
    revokeObjectURL: () => {},
  })
}

const file = new File([new Uint8Array([1, 2, 3])], 'photo.jpg', {
  type: 'image/jpeg',
})

describe('AvatarCropDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_hand_back_a_square_jpeg_named_after_the_original', async () => {
    stubImageDecoding(1200, 800)
    const drawImage = vi.fn()
    const toBlob = vi.fn((cb: (blob: Blob | null) => void) =>
      cb(new Blob([new Uint8Array([9])], { type: 'image/jpeg' })),
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      toBlob as unknown as HTMLCanvasElement['toBlob'],
    )
    const onCropped = vi.fn()

    renderWithProviders(
      <AvatarCropDialog
        file={file}
        open
        onCancel={() => {}}
        onCropped={onCropped}
      />,
    )

    await userEvent.click(
      await screen.findByRole('button', { name: 'Сохранить фото' }),
    )

    await waitFor(() => expect(onCropped).toHaveBeenCalled())
    const cropped = onCropped.mock.calls[0][0] as File
    // Расширение меняется вместе с форматом: холст отдаёт JPEG, и оставить
    // ".png" в имени значило бы соврать про содержимое.
    expect(cropped.name).toBe('photo.jpg')
    expect(cropped.type).toBe('image/jpeg')
    // Кадр квадратный и крупнее рамки: аватар на ретине занимает вдвое больше
    // физических пикселей, чем видно на экране.
    const [, , , sw, sh, , , dw, dh] = drawImage.mock.calls[0] as number[]
    expect(sw).toBe(sh)
    expect(dw).toBe(512)
    expect(dh).toBe(512)
  })

  // Минимальный масштаб — `cover`: у широкого снимка по горизонтали остаётся
  // запас, и в рамку попадает его середина, а не левый край.
  it('should_take_the_middle_of_a_wide_photo_by_default', async () => {
    stubImageDecoding(1000, 500)
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(((
      cb: (blob: Blob | null) => void,
    ) => cb(new Blob([new Uint8Array([9])]))) as unknown as HTMLCanvasElement['toBlob'])

    renderWithProviders(
      <AvatarCropDialog
        file={file}
        open
        onCancel={() => {}}
        onCropped={() => {}}
      />,
    )

    await userEvent.click(
      await screen.findByRole('button', { name: 'Сохранить фото' }),
    )

    await waitFor(() => expect(drawImage).toHaveBeenCalled())
    const [, sx, sy, sw] = drawImage.mock.calls[0] as number[]
    // Высота — узкая сторона, она и определяет масштаб: видно 500×500 из центра.
    // Сравнение приблизительное: масштаб считается делением, и точного
    // двоичного представления у результата нет.
    expect(sw).toBeCloseTo(500, 6)
    expect(sx).toBeCloseTo((1000 - 500) / 2, 6)
    expect(sy).toBeCloseTo(0, 6)
  })

  it('should_close_without_cropping_when_cancelled', async () => {
    stubImageDecoding(600, 600)
    const onCancel = vi.fn()
    const onCropped = vi.fn()

    renderWithProviders(
      <AvatarCropDialog
        file={file}
        open
        onCancel={onCancel}
        onCropped={onCropped}
      />,
    )

    await userEvent.click(
      await screen.findByRole('button', { name: 'Отмена' }),
    )

    expect(onCancel).toHaveBeenCalled()
    expect(onCropped).not.toHaveBeenCalled()
  })
})
