import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Label, PrefixedInput } from '@/shared/ui'
import { useCreateScrapeTask, type ScrapeTask } from '@/entities/scraper'

function createErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 403) return 'Недостаточно прав для запуска сбора.'
    if (error.status === 503)
      return 'Instagram-сессия недоступна — обновите cookies.'
  }
  return error.message
}

// Admin-only: starts a scrape for a hashtag. The new task's card appears on its
// own once the task list refetches (the mutation invalidates it); `onCreated` is
// an optional hook for callers that want the created task.
export function CreateScrapeTaskForm({
  onCreated,
}: {
  onCreated?: (task: ScrapeTask) => void
}) {
  const { t } = useTranslation()
  const createTask = useCreateScrapeTask()
  const [hotWord, setHotWord] = useState('')

  const canSubmit = hotWord.trim().length > 0

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    const cleaned = hotWord.replace(/^#+/, '').trim()
    createTask.mutate(
      { hotWord: cleaned },
      {
        onSuccess: (task) => {
          setHotWord('')
          onCreated?.(task)
        },
      },
    )
  }

  const errorMessage = createErrorMessage(createTask.error)

  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={onSubmit}>
      <div className="flex-1 space-y-1.5">
        <Label htmlFor="scrape-hotword">{t('misc.heshteg')}</Label>
        <PrefixedInput
          id="scrape-hotword"
          prefix="#"
          value={hotWord}
          onChange={(e) => setHotWord(e.target.value.replace(/^#+/, ''))}
          placeholder="bishkek"
          aria-label="Хештег"
        />
      </div>
      <Button type="submit" disabled={!canSubmit || createTask.isPending}>
        <Search />
        {createTask.isPending ? 'Запускаю…' : 'Найти виральные видео'}
      </Button>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive sm:w-full">
          <TriangleAlert className="size-4 shrink-0" />
          {errorMessage}
        </div>
      ) : null}
    </form>
  )
}
