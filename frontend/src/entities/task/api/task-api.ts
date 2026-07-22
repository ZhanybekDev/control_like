import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type {
  CreateTaskPayload,
  Task,
  TaskBox,
  TaskComment,
  UpdateTaskPayload,
} from '../model/types'

export const taskApi = {
  list: (box: TaskBox, signal?: AbortSignal): Promise<Task[]> =>
    apiGet<Task[]>(`/tasks?box=${box}`, { signal }),
  get: (id: number, signal?: AbortSignal): Promise<Task> =>
    apiGet<Task>(`/tasks/${id}`, { signal }),
  create: (payload: CreateTaskPayload): Promise<Task> =>
    apiPost<Task>('/tasks', payload),
  update: (id: number, payload: UpdateTaskPayload): Promise<Task> =>
    apiPatch<Task>(`/tasks/${id}`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/tasks/${id}`),
  comments: (id: number, signal?: AbortSignal): Promise<TaskComment[]> =>
    apiGet<TaskComment[]>(`/tasks/${id}/comments`, { signal }),
  addComment: (id: number, text: string): Promise<TaskComment> =>
    apiPost<TaskComment>(`/tasks/${id}/comments`, { text }),
  removeComment: (id: number, commentId: number): Promise<void> =>
    apiDelete(`/tasks/${id}/comments/${commentId}`),
}
