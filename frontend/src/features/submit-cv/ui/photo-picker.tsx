import { useEffect, useRef, useState } from 'react'
import { ImageUp } from 'lucide-react'
import {
  MAX_IMAGE_INPUT_BYTES,
  isHeic,
  prepareImageForUpload,
} from '@/shared/lib'
import { Button } from '@/shared/ui'
import { FieldError } from './form-controls'

// «Фотография» — required by the questionnaire. The picked file is converted to
// a small JPEG in the browser (iPhone HEIC included) before it ever reaches the
// form state, so what is previewed is exactly what gets uploaded.
export function PhotoPicker({
  value,
  onChange,
  error,
}: {
  value: File | undefined
  onChange: (file: File) => void
  error?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)
  // The URL currently rendered, so the previous one can be revoked when it is
  // replaced. Held in a ref because revoking is cleanup, not render state.
  const previewUrlRef = useRef<string | null>(null)

  // The picked file only ever changes through `pick`, so the preview URL is
  // created there rather than in an effect reacting to the value.
  const showPreview = (file: File): void => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = URL.createObjectURL(file)
    setPreview(previewUrlRef.current)
  }

  // Release the last URL when the form goes away.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  const pick = async (file: File): Promise<void> => {
    setPickError(null)
    if (!file.type.startsWith('image/') && !isHeic(file)) {
      setPickError('Выберите файл изображения.')
      return
    }
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setPickError('Файл слишком большой.')
      return
    }
    setConverting(true)
    try {
      const prepared = await prepareImageForUpload(file, 'photo')
      showPreview(prepared)
      onChange(prepared)
    } catch {
      setPickError('Не удалось обработать изображение. Попробуйте другое фото.')
    } finally {
      setConverting(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-muted-foreground">
        Фотография<span className="text-destructive">*</span>
      </span>
      <div className="flex items-center gap-4">
        <div className="flex size-24 items-center justify-center overflow-hidden rounded-lg border border-input bg-muted/40 text-xs text-muted-foreground">
          {preview ? (
            <img
              src={preview}
              alt="Загруженная фотография"
              className="size-full object-cover"
            />
          ) : (
            'Фото'
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Button
            type="button"
            variant="outline"
            disabled={converting}
            onClick={() => inputRef.current?.click()}
          >
            <ImageUp />
            {converting ? 'Обработка…' : value ? 'Заменить фото' : 'Выбрать фото'}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="hidden"
            aria-label="Выбрать фото"
            onChange={(event) => {
              const file = event.target.files?.[0]
              // Reset so picking the same file twice still fires a change.
              event.target.value = ''
              if (file) void pick(file)
            }}
          />
        </div>
      </div>
      <FieldError message={pickError ?? error} />
    </div>
  )
}
