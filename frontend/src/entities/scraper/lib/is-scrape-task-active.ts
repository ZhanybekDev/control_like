import type { ScrapeTask } from '../model/types'

// A scrape is "active" while the backend is still working on it. Both the poll
// intervals and the monitoring tile summary key off this single definition.
export function isScrapeTaskActive(task: ScrapeTask): boolean {
  return task.status === 'pending' || task.status === 'running'
}
