import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { taskStatusLabel } from '../lib/status-label'
import type { TaskStatus } from '../model/types'

const STATUS_CLASS: Record<TaskStatus, string> = {
  Новое: 'bg-muted text-muted-foreground',
  'В работе': 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  Выполнено: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  Принято: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
}

export function StatusBadge({
  status,
  className,
}: {
  status: TaskStatus
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-medium',
        STATUS_CLASS[status],
        className,
      )}
    >
      {taskStatusLabel(status, t)}
    </span>
  )
}
