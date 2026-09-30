import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { APP_TIME_ZONE, cn } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { StatusBadge, isOverdue, useTask } from '@/entities/task'
import { TaskComments } from '@/features/task-comments'
import { TaskStatusActions } from '@/features/task-status'
import { useMiniAppSession } from '../model/session'
import { Notice, Screen } from './screen'

/**
 * Одно задание: что сделать, до когда, кто выдал — и то, что с ним делают с
 * телефона: статус и комментарии. Правка и удаление — на сайте.
 */
export function MiniAppTask() {
  const { id = '' } = useParams<{ id: string }>()
  const taskId = Number(id)
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return <Navigate to="/tasks" replace />
  }
  return <TaskView taskId={taskId} />
}

function TaskView({ taskId }: { taskId: number }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const { userId } = useMiniAppSession()
  const query = useTask(taskId)

  if (query.isPending) {
    return (
      <Screen title={t('tasks.one')}>
        <Notice icon="spinner">{t('common.loadingShort')}</Notice>
      </Screen>
    )
  }
  if (query.isError) {
    return (
      <Screen title={t('tasks.one')}>
        <Notice
          icon="alert"
          action={{ label: t('common.retry'), onClick: () => void query.refetch() }}
        >
          {requestFailureText(query.error, t)}
        </Notice>
      </Screen>
    )
  }

  const task = query.data
  const overdue = isOverdue(task)

  return (
    <Screen title={task.title} actions={<StatusBadge status={task.status} />}>
      <div className="space-y-5">
        {task.deadline ? (
          <p
            className={cn(
              'flex items-center gap-1.5 text-sm text-muted-foreground',
              overdue && 'text-destructive',
            )}
          >
            <CalendarClock className="size-4 shrink-0" aria-hidden />
            {t('miniapp.deadline', {
              date: new Date(task.deadline).toLocaleDateString(locale, {
                timeZone: APP_TIME_ZONE,
              }),
            })}
            {overdue ? ` · ${t('miniapp.overdue')}` : ''}
          </p>
        ) : null}

        {task.description ? (
          <p className="text-sm whitespace-pre-wrap">{task.description}</p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('tasks.bezOpisaniya')}</p>
        )}

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 p-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">
              {t('tasks.create.given.person')}
            </dt>
            <dd className="truncate">{task.assignee.username}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t('tasks.givenBy')}</dt>
            <dd className="truncate">{task.assignedBy.username}</dd>
          </div>
        </dl>

        <TaskStatusActions task={task} viewerId={userId} />

        <TaskComments taskId={task.id} viewerId={userId} />
      </div>
    </Screen>
  )
}
