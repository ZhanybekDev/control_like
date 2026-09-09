import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { ImageZoom } from './image-zoom'

// Initials from a name: first letters of the first two words (e.g. "Курманалиева
// Гульнура" → "КГ"); for a single word, its first two letters ("admin" → "AD").
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

// An avatar: shows the photo at `src` when provided, otherwise the name's
// initials.
//
// Квадрат со скруглением, а не круг: у сотрудников портретные фото, и круглая
// маска срезает у них макушку и подбородок. Форма задана здесь одним местом —
// вызывающий код при нужде перебивает её своим `rounded-*` (`cn` — это
// `twMerge`), как это делает карточка в ленте дней рождения.
export function UserAvatar({
  name,
  src,
  className,
  zoomable = false,
  zoomLabel,
}: {
  name: string
  // A resolved image URL (e.g. a blob object URL). Omitted → initials.
  src?: string | null
  className?: string
  /**
   * Открывать ли фото крупно по нажатию.
   *
   * Выключено по умолчанию: аватар часто лежит внутри строки-кнопки или ссылки
   * — в списке сотрудников, в ленте дней рождения, в меню профиля, — и вложить
   * туда вторую кнопку значит и сломать разметку, и отобрать у строки её
   * собственное действие. Включают там, где нажимать больше не на что.
   */
  zoomable?: boolean
  /** Имя действия для читающих с экрана. Не задано — «Фото: <имя>». */
  zoomLabel?: string
}) {
  const { t } = useTranslation()

  if (src) {
    const photo = (
      <img
        src={src}
        alt=""
        aria-hidden
        className={cn('shrink-0 rounded-lg bg-muted object-cover', className)}
      />
    )
    // Инициалы не увеличиваются: разглядывать в них нечего, а кнопка вокруг
    // текста обещала бы фото, которого нет.
    return zoomable ? (
      <ImageZoom
        src={src}
        label={zoomLabel ?? t('common.photoOf', { name })}
        title={name}
      >
        {photo}
      </ImageZoom>
    ) : (
      photo
    )
  }
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg bg-muted font-medium text-foreground',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
