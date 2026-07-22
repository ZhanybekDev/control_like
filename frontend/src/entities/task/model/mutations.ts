import { useMutation, useQueryClient } from '@tanstack/react-query'
import { taskApi } from '../api/task-api'
import { taskKeys } from './queries'
import type { CreateTaskPayload, Task } from './types'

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
