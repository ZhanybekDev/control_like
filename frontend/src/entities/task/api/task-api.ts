import { apiGet, apiPost } from '@/shared/api'
import type { CreateTaskPayload, Task, TaskBox } from '../model/types'

export const taskApi = {
  list: (box: TaskBox, signal?: AbortSignal): Promise<Task[]> =>
    apiGet<Task[]>(`/tasks?box=${box}`, { signal }),
  create: (payload: CreateTaskPayload): Promise<Task> =>
    apiPost<Task>('/tasks', payload),
}
