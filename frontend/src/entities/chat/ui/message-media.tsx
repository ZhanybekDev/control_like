import { useTranslation } from 'react-i18next'
import { AlertTriangle, Download, FileText, Loader2, Play } from 'lucide-react'
import { useIntlLocale } from '@/shared/i18n'
import { cn } from '@/shared/lib'
import { attachmentUrl } from '../api/chat-api'
import { formatBytes, formatDuration } from '../lib/content'
import type { AttachmentView } from '../model/types'

const MAX_TILE_WIDTH = 280
const MAX_TILE_HEIGHT = 320
const MIN_TILE_WIDTH = 140
const FALLBACK_RATIO = 0.75

/** Размер плитки одиночного фото/видео: пропорции кадра в пределах пузыря. */
export function mediaBoxSize(
  width: number | null,
  height: number | null,
): { width: number; height: number } {
  if (!width || !height) {
    return { width: MAX_TILE_WIDTH, height: Math.round(MAX_TILE_WIDTH * FALLBACK_RATIO) }
  }
  const scale = Math.min(1, MAX_TILE_WIDTH / width, MAX_TILE_HEIGHT / height)
  const w = Math.max(MIN_TILE_WIDTH, Math.round(width * scale))
  return { width: w, height: Math.round((w * height) / width) }
}

function Spinner() {
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-black/30">
      <Loader2 aria-hidden className="size-6 animate-spin text-white" />
    </span>
  )
}

function FailedTile({ attachment }: { attachment: AttachmentView }) {
  const { t } = useTranslation()
  return (
    <span className="flex size-full flex-col items-center justify-center gap-1 bg-muted p-2 text-center text-xs text-destructive">
      <AlertTriangle aria-hidden className="size-5" />
      {attachment.failureReason ?? t('chat.media.failed')}
    </span>
  )
}

/**
 * Плитка фото или видео. Пока файл обрабатывается — постер (если есть) и
 * спиннер; не вышло — причина на месте картинки.
 */
export function MediaTile({
  attachment,
  onOpen,
  className,
  fill = false,
}: {
  attachment: AttachmentView
  onOpen: () => void
  className?: string
  /** Плитка альбома заполняет ячейку сетки, одиночная — держит пропорции. */
  fill?: boolean
}) {
  const { t } = useTranslation()
  const box = mediaBoxSize(attachment.width, attachment.height)
  const ready = attachment.status === 'ready'
  const video = attachment.kind === 'video'
  const preview = attachment.hasThumb
    ? attachmentUrl(attachment.id, 'thumb')
    : attachment.hasPoster
      ? attachmentUrl(attachment.id, 'poster')
      : null

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!ready}
      aria-label={video ? t('chat.media.playVideo') : t('chat.media.openPhoto')}
      className={cn(
        'relative block max-w-full overflow-hidden rounded-xl bg-muted',
        video && 'bg-black',
        fill && 'size-full',
        className,
      )}
      style={fill ? undefined : { width: box.width, aspectRatio: `${box.width} / ${box.height}` }}
    >
      {attachment.status === 'failed' ? (
        <FailedTile attachment={attachment} />
      ) : preview ? (
        <img src={preview} alt="" loading="lazy" className="size-full object-cover" />
      ) : null}
      {attachment.status === 'processing' || attachment.status === 'uploading' ? (
        <Spinner />
      ) : null}
      {video && ready ? (
        <>
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
              <Play aria-hidden className="size-5 translate-x-px fill-current" />
            </span>
          </span>
          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-white">
            {formatDuration(attachment.durationMs)}
          </span>
        </>
      ) : null}
    </button>
  )
}

/** Альбом: одна плитка — в пропорциях кадра, несколько — сеткой. */
export function MediaAlbum({
  attachments,
  onOpen,
}: {
  attachments: AttachmentView[]
  onOpen: (index: number) => void
}) {
  if (attachments.length === 1) {
    return <MediaTile attachment={attachments[0]} onOpen={() => onOpen(0)} />
  }
  return (
    <div
      className={cn(
        'grid w-[280px] max-w-full gap-0.5 overflow-hidden rounded-xl',
        attachments.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
      )}
    >
      {attachments.map((attachment, index) => (
        <div key={attachment.id} className="aspect-square">
          <MediaTile
            attachment={attachment}
            onOpen={() => onOpen(index)}
            fill
            className="rounded-none"
          />
        </div>
      ))}
    </div>
  )
}

export function FileCard({
  attachment,
  mine,
}: {
  attachment: AttachmentView
  mine: boolean
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  return (
    <a
      href={attachmentUrl(attachment.id, 'original', { download: true })}
      download={attachment.name}
      aria-label={t('chat.media.download', { name: attachment.name })}
      className="flex w-64 max-w-full items-center gap-3 rounded-lg py-0.5"
    >
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          mine ? 'bg-primary-foreground/20' : 'bg-background',
        )}
      >
        <FileText aria-hidden className="size-5" strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{attachment.name}</span>
        <span
          className={cn(
            'block text-xs',
            mine ? 'text-primary-foreground/75' : 'text-muted-foreground',
          )}
        >
          {formatBytes(attachment.size, locale)}
        </span>
      </span>
      <Download aria-hidden className="size-4 shrink-0 opacity-70" />
    </a>
  )
}
