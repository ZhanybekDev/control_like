import { useMutation, useQueryClient } from '@tanstack/react-query'
import { taskApi } from '../api/task-api'
import { taskKeys } from './queries'
import type {
  CreateTaskPayload,
  Task,
  TaskComment,
  UpdateTaskPayload,
} from './types'

// A new task lands in the actor's outbox when they assign it, and in their
// inbox when they record one given to them — so both boxes are invalidated
// rather than guessing which one moved.
export function useCreateTask() {
  const qc = useQueryClient()
  return useMutation<Task, Error, CreateTaskPayload>({
    mutationFn: (payload) => taskApi.create(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: taskKeys.all })
    },
  })
}

export function useUpdateTask(id: number) {
  const qc = useQueryClient()
  return useMutation<Task, Error, UpdateTaskPayload>({
    mutationFn: (payload) => taskApi.update(id, payload),
    onSuccess: (task) => {
      // The response is the fresh task, so seed the detail cache with it and
      // let both boxes refetch — a status change moves it between filters.
      qc.setQueryData(taskKeys.detail(id), task)
      void qc.invalidateQueries({ queryKey: taskKeys.all })
    },
  })
}

export function useDeleteTask(id: number) {
  const qc = useQueryClient()
  return useMutation<void, Error, void>({
    mutationFn: () => taskApi.remove(id),
    onSuccess: () => {
      qc.removeQueries({ queryKey: taskKeys.detail(id) })
      void qc.invalidateQueries({ queryKey: taskKeys.all })
    },
  })
}

export function useAddComment(taskId: number) {
  const qc = useQueryClient()
  return useMutation<TaskComment, Error, string>({
    mutationFn: (text) => taskApi.addComment(taskId, text),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: taskKeys.comments(taskId) })
    },
  })
}

export function useRemoveComment(taskId: number) {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (commentId) => taskApi.removeComment(taskId, commentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: taskKeys.comments(taskId) })
    },
  })
}
