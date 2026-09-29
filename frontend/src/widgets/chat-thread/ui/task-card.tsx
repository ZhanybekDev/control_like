import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CalendarClock, ClipboardList, ExternalLink, UserRound } from 'lucide-react'
import { APP_TIME_ZONE, cn } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { StatusBadge, isOverdue, type Task, type TaskStatus } from '@/entities/task'
import { useChatSurface, type PersonRef, type TaskCardView } from '@/entities/chat'
import { TaskStatusActions } from '@/features/task-status'

function participant(person: PersonRef) {
  return { id: person.userId, username: person.name }
}

/** Карточка из чата — в форму задачи, которую понимают кнопки статусов. */
export function taskOfCard(card: TaskCardView): Task {
  return {
    id: card.id,
    title: card.title,
    description: card.description,
    deadline: card.deadline,
    status: card.status as TaskStatus,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
    assignee: participant(card.assignee),
    createdBy: participant(card.createdBy),
    assignedBy: participant(card.assignedBy),
  }
}

/**
 * Живая карточка задачи в треде: статус, срок и исполнитель — такие, какие
 * они сейчас, а не на момент отправки. Кнопки — те же, что на странице
 * задачи, и доступны ровно тем, кому их разрешит сервер.
 */
export function TaskCard({
  card,
  viewerId,
  mine,
  className,
}: {
  card: TaskCardView
  viewerId: number
  mine: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const surface = useChatSurface()
  const task = taskOfCard(card)
  const overdue = isOverdue(task)

  return (
    <div
      className={cn(
        'w-72 max-w-full space-y-2 rounded-xl border bg-background p-3 text-foreground',
        mine ? 'border-primary-foreground/30' : 'border-border',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <ClipboardList aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{t('chat.task.label')}</p>
          <p className="text-sm font-semibold break-words">{card.title}</p>
        </div>
        <StatusBadge status={task.status} />
      </div>
      {card.description ? (
        <p className="line-clamp-4 text-sm whitespace-pre-wrap text-muted-foreground">
          {card.description}
        </p>
      ) : null}
      <dl className="space-y-1 text-xs">
        <div className="flex items-center gap-1.5">
          <UserRound aria-hidden className="size-3.5 text-muted-foreground" />
          <dt className="sr-only">{t('chat.task.assignee')}</dt>
          <dd>{card.assignee.name}</dd>
        </div>
        <div className={cn('flex items-center gap-1.5', overdue && 'text-destructive')}>
          <CalendarClock aria-hidden className="size-3.5 text-muted-foreground" />
          <dt className="sr-only">{t('chat.task.deadline')}</dt>
          <dd>
            {card.deadline
              ? new Date(card.deadline).toLocaleDateString(locale, {
                  day: 'numeric',
                  month: 'long',
                  timeZone: APP_TIME_ZONE,
                })
              : t('chat.task.noDeadline')}
          </dd>
        </div>
      </dl>
      <TaskStatusActions task={task} viewerId={viewerId} />
      {/* Страницы задачи в Mini App нет: там карточка — всё, что есть. */}
      {surface === 'site' ? (
        <Link
          to={`/tasks/${card.id}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <ExternalLink aria-hidden className="size-3.5" />
          {t('chat.task.open')}
        </Link>
      ) : null}
    </div>
  )
}
