import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { cn } from '@/shared/lib'
import { isOverdue } from '../lib/is-overdue'
import type { Task, TaskBox } from '../model/types'
import { StatusBadge } from './status-badge'

function formatDeadline(deadline: string): string {
  return new Date(deadline).toLocaleDateString('ru-RU')
}

// One row of the board. In the inbox the interesting counterpart is the giver;
// in the outbox it is the assignee — so the card shows whichever is not you.
export function TaskCard({ task, box }: { task: Task; box: TaskBox }) {
  const counterpart = box === 'inbox' ? task.assignedBy : task.assignee
  const counterpartLabel = box === 'inbox' ? 'Выдал' : 'Исполнитель'
  const overdue = isOverdue(task)

  return (
    <Link
      to={`/tasks/${task.id}`}
      className="flex flex-col gap-2 rounded-lg border border-border/70 px-4 py-3 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="font-medium">{task.title}</span>
        <StatusBadge status={task.status} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>
          {counterpartLabel}: {counterpart.username}
        </span>
        {task.deadline ? (
          <span
            className={cn(
              'inline-flex items-center gap-1.5',
              overdue && 'text-destructive',
            )}
          >
            <CalendarClock className="size-3.5" />
            {formatDeadline(task.deadline)}
            {overdue ? ' — просрочено' : ''}
          </span>
        ) : null}
      </div>
    </Link>
  )
}
