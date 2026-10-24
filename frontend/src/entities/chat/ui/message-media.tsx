import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Download, FileText, Loader2, Play } from 'lucide-react'
import { useIntlLocale } from '@/shared/i18n'
import { cn } from '@/shared/lib'
import { CheckOverlay } from '@/shared/ui'
import { useAttachmentUrl } from '../model/attachment-scope'
import { formatBytes, formatDuration } from '../lib/content'
import type { AttachmentView } from '../model/types'

// Плеер — отдельный чанк: он нужен, только когда в ленте есть видео.
const VideoPlayer = lazy(() =>
  import('./video-player').then((module) => ({ default: module.VideoPlayer })),
)

// Внешняя рамка кадра в пузыре: пузырь подгоняет её углы под свои (у стенки
// серии они малые). Класс-метка без своих стилей.
const MEDIA_FRAME = 'media-frame'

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
  const attachmentUrl = useAttachmentUrl()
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
      // По нему меню правой кнопки узнаёт, какое фото копировать.
      data-attachment-id={attachment.id}
      aria-label={video ? t('chat.media.playVideo') : t('chat.media.openPhoto')}
      className={cn(
        'relative block max-w-full overflow-hidden rounded-xl bg-muted',
        video && 'bg-black',
        fill ? 'size-full' : MEDIA_FRAME,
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

/** Выбор отдельных вложений альбома или пачки файлов. */
export interface AttachmentPicking {
  isPicked: (attachment: AttachmentView) => boolean
  onToggle: (attachment: AttachmentView) => void
}

/**
 * Отметка вложения в выборе сообщений: нажать можно на весь кадр или
 * карточку, кружок — в углу. Лежит поверх отметки всего сообщения.
 */
export function AttachmentPick({
  picked,
  onToggle,
  className,
}: {
  picked: boolean
  onToggle: () => void
  /** Где кружок: у фото — в правом верхнем углу, у файла — на значке. */
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <CheckOverlay
      checked={picked}
      onToggle={onToggle}
      label={t('chat.selection.toggleAttachment')}
      onMedia
      className={cn('z-20 items-start justify-end p-1.5', className)}
    />
  )
}

/**
 * Альбом: одна плитка — в пропорциях кадра, несколько — сеткой. Одиночное
 * готовое видео играет прямо в пузыре, в плеере; из альбома видео
 * открывается в просмотрщике, где листается вместе с фото.
 */
export function MediaAlbum({
  attachments,
  onOpen,
  picking,
}: {
  attachments: AttachmentView[]
  onOpen: (index: number) => void
  /** Идёт выбор сообщений — у каждой плитки альбома своя отметка. */
  picking?: AttachmentPicking
}) {
  const attachmentUrl = useAttachmentUrl()
  if (attachments.length === 1) {
    const [only] = attachments
    if (only.kind === 'video' && only.status === 'ready') {
      const box = mediaBoxSize(only.width, only.height)
      const frame = { width: box.width, aspectRatio: `${box.width} / ${box.height}` }
      return (
        <Suspense
          fallback={
            <span
              className={cn('relative block max-w-full overflow-hidden rounded-xl bg-black', MEDIA_FRAME)}
              style={frame}
            >
              {only.hasPoster ? (
                <img
                  src={attachmentUrl(only.id, 'poster')}
                  alt=""
                  className="size-full object-contain"
                />
              ) : null}
              <Spinner />
            </span>
          }
        >
          <VideoPlayer
            attachment={only}
            className={cn('max-w-full rounded-xl', MEDIA_FRAME)}
            style={frame}
          />
        </Suspense>
      )
    }
    return <MediaTile attachment={only} onOpen={() => onOpen(0)} />
  }
  return (
    <div
      className={cn(
        'grid w-[280px] max-w-full gap-0.5 overflow-hidden rounded-xl',
        MEDIA_FRAME,
        attachments.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
      )}
    >
      {attachments.map((attachment, index) => (
        <div key={attachment.id} className="relative aspect-square">
          <MediaTile
            attachment={attachment}
            onOpen={() => onOpen(index)}
            fill
            className="rounded-none"
          />
          {picking ? (
            <AttachmentPick
              picked={picking.isPicked(attachment)}
              onToggle={() => picking.onToggle(attachment)}
            />
          ) : null}
        </div>
      ))}
    </div>
  )
}

/**
 * Документ в пузыре. Скачать его можно, когда сервер закончил обработку
 * (сжатие и сверку с уже хранимыми) — до этого карточка показывает, что файл
 * ещё готовится, а не ссылку, которая ответила бы 404.
 */
export function FileCard({
  attachment,
  mine,
}: {
  attachment: AttachmentView
  mine: boolean
}) {
  const attachmentUrl = useAttachmentUrl()
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const ready = attachment.status === 'ready'
  const failed = attachment.status === 'failed'

  const body = (
    <>
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          mine ? 'bg-primary-foreground/20' : 'bg-background',
        )}
      >
        {failed ? (
          <AlertTriangle aria-hidden className="size-5 text-destructive" strokeWidth={1.5} />
        ) : (
          <FileText aria-hidden className="size-5" strokeWidth={1.5} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{attachment.name}</span>
        <span
          className={cn(
            'block truncate text-xs',
            failed
              ? 'text-destructive'
              : mine
                ? 'text-primary-foreground/75'
                : 'text-muted-foreground',
          )}
        >
          {failed
            ? (attachment.failureReason ?? t('chat.media.failed'))
            : ready
              ? formatBytes(attachment.size, locale)
              : t('chat.media.processing')}
        </span>
      </span>
      {ready ? (
        <Download aria-hidden className="size-4 shrink-0 opacity-70" />
      ) : failed ? null : (
        <Loader2 aria-hidden className="size-4 shrink-0 animate-spin opacity-70" />
      )}
    </>
  )

  const layout = 'flex w-64 max-w-full items-center gap-3 rounded-lg py-0.5'
  return ready ? (
    <a
      href={attachmentUrl(attachment.id, 'original', { download: true })}
      download={attachment.name}
      aria-label={t('chat.media.download', { name: attachment.name })}
      className={layout}
      data-attachment-id={attachment.id}
    >
      {body}
    </a>
  ) : (
    <div className={layout} aria-busy={!failed} data-attachment-id={attachment.id}>
      {body}
    </div>
  )
}
