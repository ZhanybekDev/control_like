import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Loader2, Trash2, TriangleAlert } from 'lucide-react'
import { Button, ImageZoom } from '@/shared/ui'
import {
  MAX_IMAGE_INPUT_BYTES,
  isHeic,
  prepareImageForUpload,
} from '@/shared/lib'
import {
  AccountAvatar,
  useRemoveMyAvatar,
  useUploadMyAvatar,
  type Account,
} from '@/entities/account'
import { AvatarCropDialog } from './avatar-crop-dialog'

/**
 * Своё фото: выбор файла, кадрирование и удаление.
 *
 * Живёт внутри диалога редактирования профиля, а не в шапке страницы: кнопки
 * рядом с именем висели там всегда, даже когда человек просто смотрел свою
 * карточку.
 *
 * Порядок шагов: файл → `prepareImageForUpload` (HEIC с айфона в JPEG, ужать) →
 * кадрирование → отправка. Подготовка идёт ДО кадрирования не случайно: HEIC
 * браузер не нарисует вовсе, а полноразмерный кадр с телефона тормозил бы
 * перетаскивание.
 */
export function MyAvatarEditor({ account }: { account: Account }) {
  const { t } = useTranslation()
  const upload = useUploadMyAvatar()
  const remove = useRemoveMyAvatar()
  const inputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [preview, setPreview] = useState<{ url: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)
  const [cropping, setCropping] = useState<File | null>(null)

  const busy = converting || upload.isPending || remove.isPending

  async function onPick(file: File): Promise<void> {
    setError(null)
    if (!file.type.startsWith('image/') && !isHeic(file)) {
      setError('Выберите изображение (JPEG, PNG, HEIC и т.д.).')
      return
    }
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setError('Файл слишком большой — более 30 МБ.')
      return
    }

    setConverting(true)
    try {
      setCropping(await prepareImageForUpload(file, 'avatar'))
    } catch {
      setError('Не удалось обработать изображение — попробуйте другое.')
    } finally {
      setConverting(false)
    }
  }

  function onCropped(cropped: File): void {
    const url = URL.createObjectURL(cropped)
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = url
    setPreview({ url })
    setCropping(null)
    upload.mutate(cropped, {
      onError: (cause) => {
        setPreview(null)
        setError(cause.message)
      },
    })
  }

  const shown: Account =
    preview === null ? account : { ...account, hasAvatar: preview.url !== null }

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        {preview?.url ? (
          // Только что выбранное фото: до сохранения его стоит рассмотреть,
          // потому что заменить потом — ещё одна загрузка.
          <ImageZoom src={preview.url} label={t('profile.avatarPreview')}>
            <img
              src={preview.url}
              alt=""
              aria-hidden
              className="size-16 shrink-0 rounded-lg bg-muted object-cover"
            />
          </ImageZoom>
        ) : (
          <AccountAvatar account={shown} className="size-16 text-xl" zoomable />
        )}
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-background/70">
            <Loader2 className="size-5 animate-spin" />
          </span>
        ) : null}
      </div>

      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              // Значение сбрасывается, иначе повторный выбор ТОГО ЖЕ файла не
              // вызовет onChange, и человек решит, что кнопка сломалась.
              event.target.value = ''
              if (file) void onPick(file)
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Camera />
            {shown.hasAvatar ? 'Заменить фото' : 'Загрузить фото'}
          </Button>
          {shown.hasAvatar ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => setPreview({ url: null }),
                  onError: (cause) => setError(cause.message),
                })
              }
            >
              <Trash2 />
              {t('common.delete')}
            </Button>
          ) : null}
        </div>

        {error !== null ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>

      <AvatarCropDialog
        file={cropping}
        open={cropping !== null}
        busy={upload.isPending}
        onCancel={() => setCropping(null)}
        onCropped={onCropped}
      />
    </div>
  )
}
