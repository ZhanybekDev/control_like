import type { CSSProperties } from 'react'
import { VideoPlayer as SharedVideoPlayer } from '@/shared/ui/video-player'
import { useAttachmentUrl } from '../model/attachment-scope'
import type { AttachmentView } from '../model/types'

/**
 * Видео вложения чата в общем плеере приложения. Адреса файла и постера
 * зависят от того, чья это переписка (своя или наблюдаемая), — их знает
 * `useAttachmentUrl()`, а сам плеер о чате не знает ничего.
 *
 * `active` — от просмотрщика: см. общий `VideoPlayer`.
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
  return (
    <SharedVideoPlayer
      src={attachmentUrl(attachment.id, 'original')}
      poster={attachment.hasPoster ? attachmentUrl(attachment.id, 'poster') : undefined}
      active={active}
      className={className}
      style={style}
    />
  )
}
