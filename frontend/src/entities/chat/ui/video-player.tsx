import { useEffect, useRef, type CSSProperties } from 'react'
import MediaThemeMinimal from '@player.style/minimal/react'
import { cn } from '@/shared/lib'
import { useAttachmentUrl } from '../model/attachment-scope'
import { registerPlayerTranslations } from '../lib/player-i18n'
import type { AttachmentView } from '../model/types'

registerPlayerTranslations()

// Запуск без жеста браузер вправе запретить (NotAllowedError), а пауза,
// пришедшая раньше, чем видео успело стартовать, обрывает запуск
// (AbortError). Оба случая штатные: плеер остаётся на паузе с кнопкой
// «Смотреть».
const EXPECTED_PLAY_REFUSALS = new Set(['NotAllowedError', 'AbortError'])

/**
 * Плеер видео из чата: Media Chrome в теме Minimal от player.style. Тема
 * раскладывает панель по ширине самого плеера, а не окна: в узком
 * вертикальном видео в пузыре — пуск, перемотка, звук и полный экран;
 * громкость, «картинка в картинке» и время появляются, когда есть место.
 * Видео отдаётся с Range, поэтому перемотка не ждёт, пока скачается весь
 * файл, а `preload="metadata"` не тянет его, пока не нажали «Смотреть».
 *
 * `active` задаёт просмотрщик: видео играет, пока его слайд на экране, и
 * встаёт на паузу, когда его пролистали. Соседние слайды просмотрщик рисует
 * заранее, и без этого видео играло бы за кадром. Без `active` плеер
 * управляется только своими кнопками.
 */
export function VideoPlayer({
  attachment,
  active,
  className,
  style,
}: {
  attachment: AttachmentView
  active?: boolean
  className?: string
  style?: CSSProperties
}) {
  const attachmentUrl = useAttachmentUrl()
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const element = video.current
    if (!element || active === undefined) return
    if (!active) {
      element.pause()
      return
    }
    element.play().catch((error: unknown) => {
      if (error instanceof DOMException && EXPECTED_PLAY_REFUSALS.has(error.name)) return
      throw error
    })
  }, [active])

  return (
    <MediaThemeMinimal
      className={cn('chat-player block overflow-hidden bg-black', className)}
      style={style}
    >
      <video
        ref={video}
        slot="media"
        src={attachmentUrl(attachment.id, 'original')}
        poster={attachment.hasPoster ? attachmentUrl(attachment.id, 'poster') : undefined}
        preload="metadata"
        playsInline
        className="size-full object-contain"
      />
    </MediaThemeMinimal>
  )
}
