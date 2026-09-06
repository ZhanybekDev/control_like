import { Loader2, SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useScrapeTasks } from '@/entities/scraper'
import { CreateScrapeTaskForm } from '@/features/create-scrape-task'
import { ViralVideos } from './viral-videos'

// The whole hashtag-scraper block: start a collection, then one section per
// collection. Rendered inside the «Виральные видео» modal on the monitoring
// page — no admin check here, that page is already admin-only and the backend
// answers 403 (which the form surfaces) for anyone else.
export function ViralVideosPanel() {
  const { t } = useTranslation()
  const tasksQuery = useScrapeTasks()
  const tasks = tasksQuery.data ?? []

  return (
    <div className="flex flex-col gap-8">
      <CreateScrapeTaskForm />

      {tasksQuery.isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      ) : tasksQuery.isError ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <SearchX className="size-4 shrink-0" /> {tasksQuery.error.message}
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
          <SearchX className="size-8" />
          <p>{t('misc.zapustiteSborPoHeshtegu')}</p>
        </div>
      ) : (
        tasks.map((task) => <ViralVideos key={task.id} taskId={task.id} />)
      )}
    </div>
  )
}
