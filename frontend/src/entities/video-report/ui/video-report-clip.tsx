import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Play, VideoOff } from 'lucide-react'
import { cn } from '@/shared/lib'
import { videoReportsApi } from '../api/video-reports-api'
import { videoReportDate } from '../lib/format'
import type { VideoReportView } from '../model/types'

// Плеер — отдельный чанк с Media Chrome: он нужен, только когда видео
// действительно запустили.
const VideoPlayer = lazy(() =>
  import('@/shared/ui/video-player').then((module) => ({ default: module.VideoPlayer })),
)

/**
 * Видео выезда: сначала постер, по нажатию — плеер.
 *
 * Плеер не монтируется заранее: на странице руководства их двадцать, и даже
 * `preload="metadata"` у каждого — двадцать лишних запросов к видео, которые
 * никто не смотрел. Постер грузится лениво (`loading="lazy"`), когда карточка
 * подъезжает к экрану.
 *
 * `scope` — чьими маршрутами отдаётся файл: свои видео сотрудник получает по
 * `/video-reports/me/**`, руководство — по праву `videoReports.view`.
 */
export function VideoReportClip({
  report,
  scope,
  className,
}: {
  report: VideoReportView
  scope: 'mine' | 'all'
  className?: string
}) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)
  const frame = cn('relative aspect-video w-full overflow-hidden rounded-lg bg-black', className)

  if (report.mediaDeletedAt !== null) {
    return (
      <div
        className={cn(
          'flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/40 px-3 text-center text-sm text-muted-foreground',
          className,
        )}
      >
        <VideoOff className="size-6" aria-hidden />
        {t('videoReports.clip.deleted', { date: videoReportDate(report.mediaDeletedAt) })}
      </div>
    )
  }

  const url = scope === 'mine' ? videoReportsApi.myMediaUrl : videoReportsApi.mediaUrl
  const poster = url(report.id, 'poster')

  if (playing) {
    return (
      <Suspense
        fallback={
          <span className={cn(frame, 'flex items-center justify-center')}>
            <Loader2 className="size-6 animate-spin text-white" aria-hidden />
          </span>
        }
      >
        <VideoPlayer
          src={url(report.id, 'video')}
          poster={poster}
          active
          className={cn('aspect-video w-full rounded-lg', className)}
        />
      </Suspense>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={t('videoReports.clip.play', { number: report.caseNumber })}
      className={cn(frame, 'group block cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none')}
    >
      <img src={poster} alt="" loading="lazy" className="size-full object-contain" />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-black/55 text-white transition-colors group-hover:bg-black/70">
          <Play className="size-6 translate-x-0.5" aria-hidden />
        </span>
      </span>
    </button>
  )
}
