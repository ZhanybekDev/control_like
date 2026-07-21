import { Loader2, SearchX } from 'lucide-react'
import { PageContainer } from '@/shared/ui'
import { useIsAdmin } from '@/entities/session'
import { useScrapeTasks } from '@/entities/scraper'
import { CreateScrapeTaskForm } from '@/features/create-scrape-task'
import { ViralVideos } from '@/widgets/viral-videos'

export function ScraperPage() {
  const isAdmin = useIsAdmin()
  const tasksQuery = useScrapeTasks()
  const tasks = tasksQuery.data ?? []

  return (
    <PageContainer
      title="Виральные видео"
      description="Поиск виральных Reels в Instagram по хештегу."
    >
      <div className="flex flex-col gap-8">
        {isAdmin ? <CreateScrapeTaskForm /> : null}

        {tasksQuery.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Загрузка…
          </div>
        ) : tasks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
            <SearchX className="size-8" />
            <p>Запустите сбор по хештегу, чтобы увидеть виральные видео.</p>
          </div>
        ) : (
          tasks.map((task) => <ViralVideos key={task.id} taskId={task.id} />)
        )}
      </div>
    </PageContainer>
  )
}
