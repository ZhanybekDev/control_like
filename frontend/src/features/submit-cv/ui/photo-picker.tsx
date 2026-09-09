import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageUp } from 'lucide-react'
import {
  MAX_IMAGE_INPUT_BYTES,
  isHeic,
  prepareImageForUpload,
} from '@/shared/lib'
import { Button, ImageZoom } from '@/shared/ui'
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
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  // Read from the value, not set when picking: a photo restored from a saved
  // draft was never picked in this session, and showing the empty box for it
  // would read as "your photo was lost" while the file is in fact there.
  //
  // A data URL rather than URL.createObjectURL: an object URL has to be
  // revoked, and under StrictMode the effect's cleanup runs before the effect
  // repeats — revoking the very URL the re-run then hands to the <img>, which
  // renders broken. A data URL has no such lifecycle. The photo is already
  // downscaled to a small JPEG, so holding it as base64 is cheap.
  useEffect(() => {
    if (!value) return
    const reader = new FileReader()
    reader.onload = () => setPreview(reader.result as string)
    reader.readAsDataURL(value)
    return () => reader.abort()
  }, [value])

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
      onChange(await prepareImageForUpload(file, 'photo'))
    } catch {
      setPickError('Не удалось обработать изображение. Попробуйте другое фото.')
    } finally {
      setConverting(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-muted-foreground">
        {t('cvForm.fotografiya')}<span className="text-destructive">*</span>
      </span>
      <div className="flex items-center gap-4">
        <div className="flex size-24 items-center justify-center overflow-hidden rounded-lg border border-input bg-muted/40 text-xs text-muted-foreground">
          {value && preview ? (
            // Человек только что выбрал файл с телефона и должен убедиться, что
            // это нужное фото: в квадрате 96 на 96 лица не разобрать.
            <ImageZoom
              src={preview}
              label={t('cvForm.zagruzhennayaFotografiya')}
              className="size-full"
            >
              <img
                src={preview}
                alt=""
                aria-hidden
                className="size-full object-cover"
              />
            </ImageZoom>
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
            aria-label={t('cvForm.pickPhoto')}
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
