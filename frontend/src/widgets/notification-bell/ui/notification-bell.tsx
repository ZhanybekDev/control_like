import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, ClipboardList, Loader2, MessageSquare } from 'lucide-react'
import { APP_TIME_ZONE, cn } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/ui'
import {
  useNotifications,
  useReadAllNotifications,
  useReadNotification,
  useUnreadNotifications,
  type AppNotification,
} from '@/entities/notification'

const BADGE_CAP = 99

/**
 * Колокольчик в шапке: красный бейдж с числом непрочитанного и список —
 * сообщения тредов (одна строка на тред) и задачи. Нажатие ведёт к событию и
 * гасит строку.
 */
export function NotificationBell({ footer }: { footer?: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const unread = useUnreadNotifications()
  const list = useNotifications(open)
  const read = useReadNotification()
  const readAll = useReadAllNotifications()
  const count = unread.data ?? 0
  const items = list.data?.pages.flatMap((page) => page.items) ?? []

  const openItem = (item: AppNotification) => {
    if (item.readAt === null) read.mutate(item.id)
    setOpen(false)
    navigate(item.link)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            count > 0
              ? t('notifications.bellUnread', { count })
              : t('notifications.bell')
          }
        >
          <Bell className="size-5" />
          {count > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] leading-none font-semibold text-white">
              {count > BADGE_CAP ? `${BADGE_CAP}+` : count}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <h2 className="text-sm font-semibold">{t('notifications.title')}</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => readAll.mutate()}
            disabled={count === 0 || readAll.isPending}
          >
            <CheckCheck />
            {t('notifications.readAll')}
          </Button>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {list.isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : list.isError ? (
            <p className="p-3 text-sm text-destructive">{list.error.message}</p>
          ) : items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t('notifications.empty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <NotificationRow key={item.id} item={item} onOpen={() => openItem(item)} />
              ))}
            </ul>
          )}
          {list.hasNextPage ? (
            <div className="flex justify-center p-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
              >
                {t('notifications.more')}
              </Button>
            </div>
          ) : null}
        </div>
        {footer ? <div className="border-t border-border p-2">{footer}</div> : null}
      </PopoverContent>
    </Popover>
  )
}

function NotificationRow({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const unread = item.readAt === null
  const Icon = item.kind === 'chat_message' ? MessageSquare : ClipboardList
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex w-full gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted',
          unread && 'bg-primary/5',
        )}
      >
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn('truncate text-sm', unread ? 'font-semibold' : 'font-medium')}>
              {item.title}
            </span>
            <time dateTime={item.updatedAt} className="shrink-0 text-xs text-muted-foreground">
              {new Date(item.updatedAt).toLocaleString(locale, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: APP_TIME_ZONE,
              })}
            </time>
          </span>
          <span className="line-clamp-2 text-xs text-muted-foreground">{item.body}</span>
          {item.count > 1 ? (
            <span className="text-xs font-medium text-primary">
              {t('notifications.messages', { count: item.count })}
            </span>
          ) : null}
        </span>
        {unread ? <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500" /> : null}
      </button>
    </li>
  )
}
