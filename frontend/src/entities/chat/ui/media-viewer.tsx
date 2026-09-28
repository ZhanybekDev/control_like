import { useEffect, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react'
import { attachmentUrl } from '../api/chat-api'
import type { AttachmentView } from '../model/types'

/**
 * Просмотр фото и видео на весь экран, с листанием по альбому (стрелки на
 * экране и на клавиатуре). Перенос `media-viewer` из axon на Radix Dialog.
 */
export function MediaViewer({
  items,
  index,
  caption,
  onIndexChange,
  onClose,
}: {
  items: AttachmentView[]
  index: number | null
  caption?: string
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const current = index === null ? null : (items[index] ?? null)
  const hasPrev = index !== null && index > 0
  const hasNext = index !== null && index < items.length - 1

  useEffect(() => {
    if (index === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && hasPrev) onIndexChange(index - 1)
      if (event.key === 'ArrowRight' && hasNext) onIndexChange(index + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, hasPrev, hasNext, onIndexChange])

  const closeOnEmpty = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) onClose()
  }

  const nav =
    'flex size-10 items-center justify-center rounded-full bg-black/40 text-white/90 transition-colors hover:bg-white/15'

  return (
    <DialogPrimitive.Root
      open={current !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90" />
        <DialogPrimitive.Content
          onClick={closeOnEmpty}
          className="fixed inset-0 z-50 flex flex-col outline-none"
          aria-describedby={undefined}
        >
          <DialogPrimitive.Title className="sr-only">
            {current?.kind === 'video' ? t('chat.media.video') : t('chat.media.photo')}
          </DialogPrimitive.Title>
          <div className="flex shrink-0 items-center justify-end gap-1 p-3" onClick={closeOnEmpty}>
            {items.length > 1 && index !== null ? (
              <span className="mr-auto pl-2 text-sm text-white/80">
                {index + 1} / {items.length}
              </span>
            ) : null}
            {current ? (
              <a
                href={attachmentUrl(current.id, 'original', { download: true })}
                download={current.name}
                aria-label={t('chat.media.download', { name: current.name })}
                className="flex size-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Download aria-hidden className="size-5" />
              </a>
            ) : null}
            <DialogPrimitive.Close
              aria-label={t('common.close')}
              className="flex size-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X aria-hidden className="size-5" />
            </DialogPrimitive.Close>
          </div>

          <div
            className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4"
            onClick={closeOnEmpty}
          >
            {hasPrev && index !== null ? (
              <button
                type="button"
                aria-label={t('chat.media.previous')}
                onClick={() => onIndexChange(index - 1)}
                className={`${nav} absolute left-3`}
              >
                <ChevronLeft aria-hidden className="size-6" />
              </button>
            ) : null}
            {current?.kind === 'image' ? (
              <img
                src={attachmentUrl(current.id, 'original')}
                alt={caption || current.name}
                className="max-h-full max-w-full object-contain"
              />
            ) : null}
            {current?.kind === 'video' ? (
              <video
                key={current.id}
                src={attachmentUrl(current.id, 'original')}
                poster={current.hasPoster ? attachmentUrl(current.id, 'poster') : undefined}
                controls
                autoPlay
                playsInline
                className="max-h-full max-w-full"
              />
            ) : null}
            {hasNext && index !== null ? (
              <button
                type="button"
                aria-label={t('chat.media.next')}
                onClick={() => onIndexChange(index + 1)}
                className={`${nav} absolute right-3`}
              >
                <ChevronRight aria-hidden className="size-6" />
              </button>
            ) : null}
          </div>

          {caption ? (
            <p className="shrink-0 px-6 pb-6 text-center text-sm whitespace-pre-wrap text-white/90">
              {caption}
            </p>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
