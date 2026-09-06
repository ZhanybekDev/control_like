import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, SearchX, TriangleAlert } from 'lucide-react'
import { Badge } from '@/shared/ui'
import {
  ViralVideoCard,
  useScrapeTask,
  useViralVideos,
  type ScrapeTaskStatus,
} from '@/entities/scraper'

const STATUS_META: Record<
  ScrapeTaskStatus,
  { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }
> = {
  pending: { label: 'ожидает', variant: 'outline' },
  running: { label: 'идёт сбор', variant: 'secondary' },
  completed: { label: 'готово', variant: 'default' },
  failed: { label: 'ошибка', variant: 'destructive' },
}

// A self-contained card for one hashtag scrape task: its own header (tag + live
// status), and a progress bar while running / an error if failed / the viral
// reels (sorted by score server-side) once it completes.
export function ViralVideos({ taskId }: { taskId: number }) {
  const { t } = useTranslation()
  const taskQuery = useScrapeTask(taskId)
  const task = taskQuery.data
  const status = task?.status
  // Only load videos once the scrape has finished.
  const videosQuery = useViralVideos(status === 'completed' ? taskId : null)
  const videos = videosQuery.data ?? []

  const content = ((): ReactNode => {
    if (taskQuery.isLoading || (!task && !taskQuery.isError)) {
      return (
        <div className="flex items-center gap-2 py-6 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      )
    }
    if (taskQuery.isError) {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> {taskQuery.error.message}
        </div>
      )
    }
    if (status === 'failed') {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          Сбор не удался: {task?.error ?? 'неизвестная ошибка'}
        </div>
      )
    }
    if (status === 'pending' || status === 'running') {
      return (
        <div className="flex flex-col gap-2 py-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('monitoring.collectingViral')}
            {task && task.totalVideos > 0
              ? ` ${task.processedVideos}/${task.totalVideos}`
              : ''}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${task?.progress ?? 0}%` }}
            />
          </div>
        </div>
      )
    }
    if (videosQuery.isLoading) {
      return (
        <div className="flex items-center gap-2 py-6 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('misc.zagruzkaVideo')}
        </div>
      )
    }
    if (videos.length === 0) {
      return (
        <div className="flex items-center gap-2 py-6 text-muted-foreground">
          <SearchX className="size-5" /> {t('misc.viralnyhVideoNeNaydeno')}
        </div>
      )
    }
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {videos.map((video) => (
          <ViralVideoCard key={video.id} video={video} />
        ))}
      </div>
    )
  })()

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border-b pb-2">
        <h2 className="text-lg font-semibold tracking-tight">
          #{task?.hotWord ?? '…'}
        </h2>
        {status ? (
          <Badge variant={STATUS_META[status].variant} className="font-normal">
            {STATUS_META[status].label}
          </Badge>
        ) : null}
        {status === 'completed' ? (
          <span className="text-sm text-muted-foreground">
            {videos.length} видео
          </span>
        ) : null}
      </div>
      {content}
    </section>
  )
}
