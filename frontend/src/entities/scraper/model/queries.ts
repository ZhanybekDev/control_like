import { useQuery } from '@tanstack/react-query'
import { scraperApi } from '../api/scraper-api'
import type { ScrapeTask, ScrapedVideo } from './types'

const TASK_POLL_INTERVAL_MS = 3000

export const scraperKeys = {
  all: ['scraper'] as const,
  tasks: () => [...scraperKeys.all, 'tasks'] as const,
  task: (id: number) => [...scraperKeys.all, 'task', id] as const,
  videos: (taskId: number) => [...scraperKeys.all, 'videos', taskId] as const,
}

export function useScrapeTasks() {
  return useQuery<ScrapeTask[]>({
    queryKey: scraperKeys.tasks(),
    queryFn: ({ signal }) => scraperApi.listTasks(signal),
  })
}

// Polls a task while it's still working (pending/running); stops as soon as it
// reaches a terminal state (completed/failed), so it never loops forever.
export function useScrapeTask(id: number | null) {
  return useQuery<ScrapeTask>({
    queryKey: scraperKeys.task(id ?? -1),
    queryFn: ({ signal }) => scraperApi.getTask(id as number, signal),
    enabled: id !== null,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'pending' || status === 'running'
        ? TASK_POLL_INTERVAL_MS
        : false
    },
  })
}

export function useViralVideos(taskId: number | null) {
  return useQuery<ScrapedVideo[]>({
    queryKey: scraperKeys.videos(taskId ?? -1),
    queryFn: ({ signal }) => scraperApi.listVideos(taskId as number, signal),
    enabled: taskId !== null,
  })
}
