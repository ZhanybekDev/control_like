import { useEffect, useRef, type CSSProperties } from 'react'
import MediaThemeMinimal from '@player.style/minimal/react'
import { cn } from '@/shared/lib'
import { registerPlayerTranslations } from '@/shared/lib/player-i18n'

registerPlayerTranslations()

// Запуск без жеста браузер вправе запретить (NotAllowedError), а пауза,
// пришедшая раньше, чем видео успело стартовать, обрывает запуск
// (AbortError). Оба случая штатные: плеер остаётся на паузе с кнопкой
// «Смотреть».
const EXPECTED_PLAY_REFUSALS = new Set(['NotAllowedError', 'AbortError'])

/**
 * Плеер видео приложения: Media Chrome в теме Minimal от player.style. Тема
 * раскладывает панель по ширине самого плеера, а не окна: в узком
 * вертикальном кадре — пуск, перемотка, звук и полный экран; громкость,
 * «картинка в картинке» и время появляются, когда есть место. Видео
 * отдаётся с Range, поэтому перемотка не ждёт, пока скачается весь файл, а
 * `preload="metadata"` не тянет его, пока не нажали «Смотреть».
 *
 * `active` задаёт внешний хозяин: видео играет, пока `active`, и встаёт на
 * паузу, когда его сняли. Просмотрщик чата рисует соседние слайды заранее,
 * и без этого видео играло бы за кадром. Без `active` плеер управляется
 * только своими кнопками.
 *
 * Модуль тянет Media Chrome, поэтому в общий индекс `shared/ui` он не входит:
 * его подгружают отдельным чанком там, где видео действительно есть.
 */
export function VideoPlayer({
  src,
  poster,
  active,
  className,
  style,
}: {
  src: string
  poster?: string
  active?: boolean
  className?: string
  style?: CSSProperties
}) {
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
      className={cn('video-player block overflow-hidden bg-black', className)}
      style={style}
    >
      <video
        ref={video}
        slot="media"
        src={src}
        poster={poster}
        preload="metadata"
        playsInline
        className="size-full object-contain"
      />
    </MediaThemeMinimal>
  )
}
