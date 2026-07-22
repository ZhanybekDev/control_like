import type { Task } from '../model/types'

/**
 * Mirrors the backend's authorization exactly, so the UI offers precisely the
 * actions the API would accept. Deriving these per component is what lets the
 * two drift apart, so every consumer reads them from here.
 */

// Whoever entered the task or is named as its giver. In «я выдаю» that is one
// person; in «мне выдали» it is both the person who typed it in and the giver.
export function isOwner(task: Task, viewerId: number): boolean {
  return task.createdBy.id === viewerId || task.assignedBy.id === viewerId
}

export function isParticipant(task: Task, viewerId: number): boolean {
  return task.assignee.id === viewerId || isOwner(task, viewerId)
}

// An accepted task is frozen: no content edits, no status moves. Only deletion
// remains, which is why canDelete does not consider the status.
export function canEditContent(task: Task, viewerId: number): boolean {
  return task.status !== 'Принято' && isOwner(task, viewerId)
}

export function canDelete(task: Task, viewerId: number): boolean {
  return isOwner(task, viewerId)
}

export function canSetStatus(task: Task, viewerId: number): boolean {
  return task.status !== 'Принято' && task.assignee.id === viewerId
}

// Acceptance belongs to the giver alone — otherwise the creator of a task given
// to them could sign off their own work.
export function canAccept(task: Task, viewerId: number): boolean {
  return task.status === 'Выполнено' && task.assignedBy.id === viewerId
}
