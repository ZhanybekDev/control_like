import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ENV } from '@/shared/config'
import { cn } from '@/shared/lib'
import { shiftPhotoUrl } from '../api/activity-api'

/**
 * Миниатюра кадра прихода.
 *
 * Загружается только когда попала в область видимости. Иначе месяц из двадцати смен
 * даёт двадцать одновременных запросов, а глобальный ThrottlerGuard считает их по IP —
 * страница упиралась бы в лимит на ровном месте.
 *
 * Тянется через fetch, а не через `src`: так можно показать понятную заглушку, когда
 * кадра нет, вместо «битой картинки» браузера.
 */
export function ShiftPhoto({
  shiftId,
  className = 'size-14',
  emptyLabel,
}: {
  shiftId: number
  /** Размер и форма кадра. Миниатюра в списке и обложка карточки — разные. */
  className?: string
  emptyLabel?: string
}) {
  const { t } = useTranslation()
  // Подпись по умолчанию — из перевода, а не из значения параметра: иначе она
  // осталась бы русской на кыргызском интерфейсе.
  const emptyText = emptyLabel ?? t('activity.noPhoto')
  const holderRef = useRef<HTMLDivElement | null>(null)
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const holder = holderRef.current
    if (!holder) return
    if (typeof IntersectionObserver === 'undefined') {
      // Старый браузер или тестовое окружение: показываем кадр сразу, чтобы функция не
      // исчезла совсем. Через микротаск — синхронный setState в эффекте даёт каскад
      // перерисовок.
      let cancelled = false
      void Promise.resolve().then(() => {
        if (!cancelled) setVisible(true)
      })
      return () => {
        cancelled = true
      }
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    })
    observer.observe(holder)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return

    let objectUrl: string | null = null
    let cancelled = false

    const load = async () => {
      try {
        const response = await fetch(`${ENV.apiBaseUrl}${shiftPhotoUrl(shiftId)}`, {
          credentials: 'include',
        })
        if (!response.ok) throw new Error(String(response.status))
        const blob = await response.blob()
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch {
        if (!cancelled) setFailed(true)
      }
    }
    void load()

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [shiftId, visible])

  if (failed) {
    return (
      <div
        ref={holderRef}
        className={cn(
          'flex flex-none items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground',
          className,
        )}
      >
        {emptyText}
      </div>
    )
  }

  if (url === null) {
    return (
      <div
        ref={holderRef}
        className={cn('flex-none animate-pulse rounded-md bg-muted', className)}
      />
    )
  }

  return (
    <div ref={holderRef} className="flex-none">
      <img
        src={url}
        alt={t('activity.checkinPhoto')}
        className={cn('rounded-md object-cover', className)}
      />
    </div>
  )
}
