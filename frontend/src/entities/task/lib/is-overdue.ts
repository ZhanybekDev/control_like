import type { Task } from '../model/types'

// A task is overdue while its deadline has passed and it has not been accepted.
// Derived on the client — the backend stores no such flag.
export function isOverdue(task: Pick<Task, 'deadline' | 'status'>): boolean {
  if (!task.deadline || task.status === 'Принято') return false
  return new Date(task.deadline).getTime() < Date.now()
}
