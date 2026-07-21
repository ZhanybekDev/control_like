import { apiGet, apiPost } from '@/shared/api'
import type {
  CreateScrapeTaskPayload,
  ScrapeTask,
  ScrapedVideo,
} from '../model/types'

export const scraperApi = {
  listTasks: (signal?: AbortSignal): Promise<ScrapeTask[]> =>
    apiGet<ScrapeTask[]>('/scraper/tasks', { signal }),
  getTask: (id: number, signal?: AbortSignal): Promise<ScrapeTask> =>
    apiGet<ScrapeTask>(`/scraper/tasks/${id}`, { signal }),
  createTask: (payload: CreateScrapeTaskPayload): Promise<ScrapeTask> =>
    apiPost<ScrapeTask>('/scraper/tasks', payload),
  listVideos: (taskId: number, signal?: AbortSignal): Promise<ScrapedVideo[]> =>
    apiGet<ScrapedVideo[]>(`/scraper/videos?taskId=${taskId}`, { signal }),
}
