import type { Task } from '../model/types'

// «Непринятые» is the number that matters on a board: everything still owed,
// regardless of how far along it is.
export function unacceptedCount(tasks: Pick<Task, 'status'>[]): number {
  return tasks.filter((task) => task.status !== 'Принято').length
}
