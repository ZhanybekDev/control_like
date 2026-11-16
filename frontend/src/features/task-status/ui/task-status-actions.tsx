import { Check, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import {
  ASSIGNEE_STATUSES,
  canAccept,
  canSetStatus,
  taskStatusLabel,
  useUpdateTask,
  type Task,
} from '@/entities/task'

// Status buttons for the assignee and «Принять задание» for the giver. Which
// ones render comes from the shared permission helpers, so the UI never offers
// an action the backend would refuse.
export function TaskStatusActions({
  task,
  viewerId,
}: {
  task: Task
  viewerId: number
}) {
  const { t } = useTranslation()
  const update = useUpdateTask(task.id)

  const mayMove = canSetStatus(task, viewerId)
  const mayAccept = canAccept(task, viewerId)
  if (!mayMove && !mayAccept) return null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {mayMove
          ? ASSIGNEE_STATUSES.map((status) => (
              <Button
                key={status}
                variant={task.status === status ? 'default' : 'outline'}
                size="sm"
                disabled={update.isPending || task.status === status}
                onClick={() => update.mutate({ status })}
              >
                {taskStatusLabel(status, t)}
              </Button>
            ))
          : null}

        {mayAccept ? (
          <Button
            size="sm"
            disabled={update.isPending}
            onClick={() => update.mutate({ status: 'Принято' })}
          >
            <Check />
            {t('tasks.prinyatZadanie')}
          </Button>
        ) : null}
      </div>

      {update.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {update.error.message}
        </p>
      ) : null}
    </div>
  )
}
