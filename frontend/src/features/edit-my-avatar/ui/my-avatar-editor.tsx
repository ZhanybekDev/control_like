import { useRef, useState } from 'react'
import { Camera, Loader2, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/shared/ui'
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

/**
 * Своё фото на странице «Обо мне».
 *
 * До сих пор аватар ставил только администратор из карточки сотрудника — за
 * собственным лицом человеку приходилось идти к нему. Маршрут здесь другой
 * (`/accounts/me/avatar`): аккаунт сервер берёт из сессии, поэтому право
 * `accounts.manage` не нужно и чужую карточку не тронуть.
 *
 * Показ — сразу, не дожидаясь ответа сервера: снимок уже выбран, и ждать
 * загрузки, глядя на прежнее фото, незачем. Если запрос провалится, превью
 * снимается и появляется причина — иначе человек ушёл бы со страницы уверенным,
 * что фото сохранено.
 */
export function MyAvatarEditor({ account }: { account: Account }) {
  const upload = useUploadMyAvatar()
  const remove = useRemoveMyAvatar()
  const inputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [preview, setPreview] = useState<{ url: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)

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
      // HEIC с айфона конвертируется в JPEG, любое изображение ужимается: в
      // базе лежит компактный кадр, который откроет любой браузер.
      const prepared = await prepareImageForUpload(file, 'avatar')
      const url = URL.createObjectURL(prepared)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = url
      setPreview({ url })
      upload.mutate(prepared, {
        onError: (cause) => {
          setPreview(null)
          setError(cause.message)
        },
      })
    } catch {
      setError('Не удалось обработать изображение — попробуйте другое.')
    } finally {
      setConverting(false)
    }
  }

  const shown: Account =
    preview === null
      ? account
      : { ...account, hasAvatar: preview.url !== null }

  return (
    <div className="flex flex-col items-center gap-3 sm:items-start">
      <div className="relative">
        {preview?.url ? (
          <img
            src={preview.url}
            alt=""
            aria-hidden
            className="size-16 shrink-0 rounded-full bg-muted object-cover"
          />
        ) : (
          <AccountAvatar account={shown} className="size-16 text-xl" />
        )}
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
            <Loader2 className="size-5 animate-spin" />
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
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
            Удалить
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
  )
}
