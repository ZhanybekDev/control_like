import { useMutation, useQueryClient } from '@tanstack/react-query'
import { scraperApi } from '../api/scraper-api'
import { scraperKeys } from './queries'
import type { CreateScrapeTaskPayload, ScrapeTask } from './types'

// Creates a scrape task (starts scraping server-side) and refreshes the task list.
export function useCreateScrapeTask() {
  const qc = useQueryClient()
  return useMutation<ScrapeTask, Error, CreateScrapeTaskPayload>({
    mutationFn: (payload) => scraperApi.createTask(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: scraperKeys.tasks() }),
  })
}
