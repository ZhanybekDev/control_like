import { useQuery } from '@tanstack/react-query'
import { taskApi } from '../api/task-api'
import type { Task, TaskBox, TaskComment } from './types'

export const taskKeys = {
  all: ['tasks'] as const,
  list: (box: TaskBox) => [...taskKeys.all, 'list', box] as const,
  detail: (id: number) => [...taskKeys.all, 'detail', id] as const,
  comments: (id: number) => [...taskKeys.all, 'comments', id] as const,
}

// One box of the board. Both boxes are separate queries so a task moving
// between them refetches only what changed.
export function useTasks(box: TaskBox) {
  return useQuery<Task[]>({
    queryKey: taskKeys.list(box),
    queryFn: ({ signal }) => taskApi.list(box, signal),
  })
}

export function useTask(id: number) {
  return useQuery<Task>({
    queryKey: taskKeys.detail(id),
    queryFn: ({ signal }) => taskApi.get(id, signal),
  })
}

// Polled so a reply from the other side shows up without a manual refresh.
const COMMENTS_REFETCH_MS = 15_000

export function useTaskComments(id: number) {
  return useQuery<TaskComment[]>({
    queryKey: taskKeys.comments(id),
    queryFn: ({ signal }) => taskApi.comments(id, signal),
    refetchInterval: COMMENTS_REFETCH_MS,
  })
}
