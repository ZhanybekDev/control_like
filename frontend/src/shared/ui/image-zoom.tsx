import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './dialog'
import { cn } from '@/shared/lib'

/**
 * Изображение, которое открывается крупно по нажатию.
 *
 * Миниатюры в интерфейсе мелкие — аватар в карточке это 96 пикселей, фото
 * кандидата столько же, — и разглядеть на них лицо или подпись на чеке нельзя.
 * Открывается тот же `src`, что показан в миниатюре: второго запроса нет, а
 * значит нет и ожидания у того, кто уже видит картинку.
 *
 * Диалог, а не своя подложка: закрытие по Esc, возврат фокуса и блокировка
 * прокрутки под окном уже решены в `Dialog`, и второй такой механизм в проекте
 * разошёлся бы с первым.
 *
 * Обёртка — `button`, потому что это действие: его видно с клавиатуры и слышно
 * тем, кто читает страницу с экрана. Сама миниатюра остаётся декоративной
 * (`alt=""` внутри), а имя действию даёт `label`.
 */
export function ImageZoom({
  src,
  label,
  title,
  className,
  children,
}: {
  /** Готовый адрес: blob-URL авторизованной загрузки или обычная ссылка. */
  src: string
  /** Что откроется — «Фото: Иван Иванов». Читается с экрана, в глаза не бросается. */
  label: string
  /** Заголовок окна. Не задан — берётся `label`. */
  title?: string
  className?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen(true)}
        className={cn(
          'cursor-zoom-in rounded-lg transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          className,
        )}
      >
        {children}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        {/* Ширина по картинке, а не по сетке диалогов: портрет в окне на всю
            ширину экрана висел бы посреди пустого поля. */}
        <DialogContent className="w-auto max-w-[95vw] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{title ?? label}</DialogTitle>
          </DialogHeader>
          {/* `object-contain` и потолок по высоте: снимок в полный рост не
              должен выезжать за экран, а обрезать его кадрированием нельзя —
              разглядывать пришли именно его. */}
          <img
            src={src}
            alt={t('common.enlargedImage')}
            className="max-h-[80vh] w-auto rounded-lg object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
