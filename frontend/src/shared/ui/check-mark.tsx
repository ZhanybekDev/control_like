import type { MouseEvent } from 'react'
import { Check, Minus } from 'lucide-react'
import { cn } from '@/shared/lib'

/** Отмечено, нет или частично (из альбома выбраны не все фото). */
export type CheckState = boolean | 'mixed'

/**
 * Отметка выбора: кружок — выбор сообщений и фото, квадрат — список, где
 * отмечают несколько пунктов. Сама по себе не кнопка: нажимают на строку или
 * карточку, в которой она стоит.
 */
export function CheckMark({
  checked,
  shape = 'circle',
  onMedia = false,
  className,
}: {
  checked: CheckState
  shape?: 'circle' | 'square'
  /** Поверх фото: белая обводка на тёмной подложке видна на любом кадре. */
  onMedia?: boolean
  className?: string
}) {
  const circle = shape === 'circle'
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-5 shrink-0 items-center justify-center transition-colors',
        circle ? 'rounded-full border-2' : 'rounded border',
        checked !== false
          ? 'border-primary bg-primary text-primary-foreground'
          : onMedia
            ? 'border-white bg-black/30'
            : circle
              ? 'border-muted-foreground/50 bg-background'
              : 'border-input',
        onMedia && 'shadow-sm',
        className,
      )}
    >
      {checked === 'mixed' ? (
        <Minus className="size-3" strokeWidth={3} />
      ) : checked ? (
        <Check className={circle ? 'size-3' : 'size-3.5'} strokeWidth={circle ? 3 : 2} />
      ) : null}
    </span>
  )
}

/**
 * Отметка поверх карточки: нажать можно на всю её площадь. Где стоит кружок и
 * в каком слое лежит кнопка — задаёт `className` (выравнивание flex и `z-*`).
 */
export function CheckOverlay({
  checked,
  onToggle,
  label,
  onMedia,
  onContextMenu,
  className,
}: {
  checked: CheckState
  onToggle: () => void
  label: string
  onMedia?: boolean
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void
  className?: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      onContextMenu={onContextMenu}
      className={cn(
        'absolute inset-0 flex cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        className,
      )}
    >
      <CheckMark checked={checked} onMedia={onMedia} />
    </button>
  )
}
