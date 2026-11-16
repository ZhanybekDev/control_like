import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, CalendarClock, Loader2, TriangleAlert } from 'lucide-react'
import { PageContainer } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useCurrentUser } from '@/entities/session'
import {
  StatusBadge,
  canDelete,
  canEditContent,
  isOverdue,
  useTask,
} from '@/entities/task'
import { EditTaskDialog } from '@/features/edit-task'
import { DeleteTaskButton } from '@/features/delete-task'
import { TaskStatusActions } from '@/features/task-status'
import { SendTaskCardButton } from '@/features/send-task-to-cabinet'
import { TaskComments } from '@/features/task-comments'

// Числовая дата — дд.мм.гггг на обоих языках: для ky-KG браузеры и Node
// выдают разный, местами путаный порядок (например «2026-12-03» для 12 марта).
const NUMERIC_DATE_LOCALE = 'ru-RU'

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value}</span>
    </div>
  )
}

export function TaskPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const taskId = Number(id)
  const { data: me } = useCurrentUser()
  const query = useTask(taskId)

  if (query.isLoading || !me) {
    return (
      <PageContainer title={t('tasks.one')}>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      </PageContainer>
    )
  }

  if (query.isError) {
    return (
      <PageContainer title={t('tasks.one')}>
        <div className="flex flex-col items-start gap-4">
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {query.error.message}
          </div>
          <Link
            to="/tasks"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />{t('tasks.kSpiskuZadaniy')}
          </Link>
        </div>
      </PageContainer>
    )
  }

  const task = query.data
  if (!task) return null

  const overdue = isOverdue(task)

  return (
    <PageContainer title={task.title}>
      <div className="flex max-w-3xl flex-col gap-6">
        <Link
          to="/tasks"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />{t('tasks.kSpiskuZadaniy')}
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={task.status} />
          {task.deadline ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-sm text-muted-foreground',
                overdue && 'text-destructive',
              )}
            >
              <CalendarClock className="size-4" />
              {t('tasks.deadlineUntil', {
                date: new Date(task.deadline).toLocaleDateString(NUMERIC_DATE_LOCALE),
              })}
              {overdue ? ` — ${t('tasks.overdue')}` : ''}
            </span>
          ) : null}
        </div>

        {task.description ? (
          <p className="text-sm whitespace-pre-wrap">{task.description}</p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('tasks.bezOpisaniya')}</p>
        )}

        <div className="grid gap-4 rounded-lg border border-border/70 p-4 sm:grid-cols-3">
          <Field label={t('tasks.create.given.person')} value={task.assignee.username} />
          <Field label={t('tasks.givenBy')} value={task.assignedBy.username} />
          <Field label={t('tasks.createdBy')} value={task.createdBy.username} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TaskStatusActions task={task} viewerId={me.id} />
          <SendTaskCardButton taskId={task.id} />
        </div>

        <TaskComments taskId={task.id} viewerId={me.id} />

        {canEditContent(task, me.id) || canDelete(task, me.id) ? (
          <div className="flex flex-wrap gap-2 border-t border-border/70 pt-4">
            {canEditContent(task, me.id) ? <EditTaskDialog task={task} /> : null}
            {canDelete(task, me.id) ? <DeleteTaskButton task={task} /> : null}
          </div>
        ) : null}
      </div>
    </PageContainer>
  )
}
