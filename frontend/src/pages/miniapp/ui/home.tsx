import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  ChevronRight,
  ClipboardList,
  MessagesSquare,
  NotebookPen,
} from 'lucide-react'
import { badgeCount, cn } from '@/shared/lib'
import { useChatMe, useRooms } from '@/entities/chat'
import { useMyKpdToday } from '@/entities/kpd'
import { unacceptedCount, useTasks } from '@/entities/task'
import { useMiniAppSession } from '../model/session'
import { Screen } from './screen'

interface Status {
  text: string
  /** Требует внимания — написать КПД, принять задание, прочитать. */
  pending: boolean
  count?: number
}

/**
 * Главный экран Mini App: КПД, задания, чаты. У каждого раздела — одна строка
 * о главном: написан ли сегодняшний КПД, сколько заданий ждёт, сколько
 * непрочитанного, чтобы понять, куда идти, не открывая все три.
 */
export function MiniAppHome() {
  const { t } = useTranslation()
  const session = useMiniAppSession()
  const kpd = useKpdStatus()
  const tasks = useTasksStatus()
  const chats = useChatsStatus()

  return (
    <Screen title={t('miniapp.hello', { name: session.fullName })}>
      <nav aria-label={t('nav.menuLabel')}>
        <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
          <li>
            <Section
              to="/kpd"
              icon={NotebookPen}
              title={t('nav.activity')}
              status={kpd}
            />
          </li>
          <li>
            <Section
              to="/tasks"
              icon={ClipboardList}
              title={t('nav.tasks')}
              status={tasks}
            />
          </li>
          <li>
            <Section
              to="/chats"
              icon={MessagesSquare}
              title={t('nav.chats')}
              status={chats}
            />
          </li>
        </ul>
      </nav>
    </Screen>
  )
}

function Section({
  to,
  icon: Icon,
  title,
  status,
}: {
  to: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  title: string
  status: Status
}) {
  return (
    <Link
      to={to}
      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors active:bg-muted hover:bg-muted/60"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span
          className={cn(
            'block text-sm',
            status.pending ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {status.text}
        </span>
      </span>
      {status.count !== undefined && status.count > 0 ? (
        <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums">
          {badgeCount(status.count)}
        </span>
      ) : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}

function useKpdStatus(): Status {
  const { t } = useTranslation()
  const today = useMyKpdToday()
  if (today.isPending) return { text: t('common.loadingShort'), pending: false }
  if (today.isError) return { text: t('miniapp.loadFailed'), pending: false }
  if (today.data.report !== null) return { text: t('kpdCard.done'), pending: false }
  // Судисполнителю «Написать КПД» не предлагаем: текст ему закрыт, день
  // сдаётся видеоотчётом на сайте.
  return today.data.mode === 'video'
    ? { text: t('miniapp.kpdByVideo'), pending: true }
    : { text: t('miniapp.kpdMissing'), pending: true }
}

function useTasksStatus(): Status {
  const { t } = useTranslation()
  const inbox = useTasks('inbox')
  if (inbox.isPending) return { text: t('common.loadingShort'), pending: false }
  if (inbox.isError) return { text: t('miniapp.loadFailed'), pending: false }
  if (inbox.data.length === 0) return { text: t('miniapp.noTasks'), pending: false }
  const count = unacceptedCount(inbox.data)
  return count > 0
    ? { text: t('miniapp.unaccepted', { count }), pending: true, count }
    : { text: t('miniapp.allAccepted'), pending: false }
}

function useChatsStatus(): Status {
  const { t } = useTranslation()
  const me = useChatMe()
  const seated = Boolean(me.data?.cabinet)
  const rooms = useRooms(seated)
  if (me.isPending) return { text: t('common.loadingShort'), pending: false }
  if (me.isError) return { text: t('miniapp.loadFailed'), pending: false }
  if (!seated) return { text: t('chat.noCabinetTitle'), pending: false }
  if (rooms.isPending) return { text: t('common.loadingShort'), pending: false }
  if (rooms.isError) return { text: t('miniapp.loadFailed'), pending: false }
  const count = rooms.data.reduce((sum, room) => sum + room.unread, 0)
  return count > 0
    ? { text: t('miniapp.unread', { count }), pending: true, count }
    : { text: t('miniapp.noUnread'), pending: false }
}
