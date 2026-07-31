import { useQuery } from '@tanstack/react-query'
import { scraperApi } from '../api/scraper-api'
import { isScrapeTaskActive } from '../lib/is-scrape-task-active'
import type { ScrapeTask, ScrapedVideo } from './types'

const TASK_POLL_INTERVAL_MS = 3000

export const scraperKeys = {
  all: ['scraper'] as const,
  tasks: () => [...scraperKeys.all, 'tasks'] as const,
  task: (id: number) => [...scraperKeys.all, 'task', id] as const,
  videos: (taskId: number) => [...scraperKeys.all, 'videos', taskId] as const,
}

// Polls the list while any task is still working, so a summary rendered from it
// (e.g. the monitoring tile) keeps up with a scrape in flight. Stops once every
// task has reached a terminal state.
export function useScrapeTasks() {
  return useQuery<ScrapeTask[]>({
    queryKey: scraperKeys.tasks(),
    queryFn: ({ signal }) => scraperApi.listTasks(signal),
    refetchInterval: (query) =>
      query.state.data?.some(isScrapeTaskActive) ? TASK_POLL_INTERVAL_MS : false,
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
      const task = query.state.data
      return task && isScrapeTaskActive(task) ? TASK_POLL_INTERVAL_MS : false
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
