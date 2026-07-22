// Status values are the labels themselves — the backend stores these exact
// strings, so renaming one would be a data migration.
export const TASK_STATUSES = [
  'Новое',
  'В работе',
  'Выполнено',
  'Принято',
] as const

export type TaskStatus = (typeof TASK_STATUSES)[number]

// The statuses the assignee may set. «Принято» belongs to the giver alone.
export const ASSIGNEE_STATUSES = [
  'Новое',
  'В работе',
  'Выполнено',
] as const satisfies readonly TaskStatus[]

// inbox — what I have to do; outbox — what I handed out.
export type TaskBox = 'inbox' | 'outbox'

export interface TaskParticipant {
  id: number
  username: string
}

export interface Task {
  id: number
  title: string
  description: string
  deadline: string | null
  status: TaskStatus
  createdAt: string
  updatedAt: string
  assignee: TaskParticipant
  createdBy: TaskParticipant
  // The giver: owns the outcome and is the only one who may accept.
  assignedBy: TaskParticipant
}

export interface CreateTaskPayload {
  assigneeId: number
  title: string
  description?: string
  deadline?: string
  // Only for «мне выдали задание», where the actor is also the assignee.
  assignedById?: number
}

// Content fields and status are authorized separately on the backend, so a
// payload mixing them is only accepted from someone entitled to both.
export interface UpdateTaskPayload {
  title?: string
  description?: string
  // null clears the deadline; omitting the field leaves it untouched.
  deadline?: string | null
  status?: TaskStatus
}

export interface TaskComment {
  id: number
  text: string
  createdAt: string
  author: TaskParticipant
}
