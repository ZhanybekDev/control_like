import { Link } from 'react-router-dom'
import { Heart, Loader2, MessageCircle, Send, Trash2 } from 'lucide-react'
import { Badge, Button, Card } from '@/shared/ui'
import { formatCheckedAt, formatCount } from '../lib/format'
import { useRemindMonitoredPost } from '../model/mutations'
import { MonitoredThumbnail } from './monitored-thumbnail'
import type { MonitoredPostSummary } from '../model/types'

export function MonitoredPostCard({
  post,
  onDelete,
  readOnly = false,
}: {
  post: MonitoredPostSummary
  onDelete: (id: number) => void
  readOnly?: boolean
}) {
  const remind = useRemindMonitoredPost()

  function onRemind() {
    if (remind.isPending) return
    if (
      window.confirm(
        'Отправить напоминание о посте в Telegram всем, кто зарегистрирован в боте?',
      )
    ) {
      remind.mutate(post.id)
    }
  }

  return (
    <Card className="group/post relative gap-0 py-0">
      <Link to={`/monitoring/${post.id}`} className="block">
        <MonitoredThumbnail
          id={post.id}
          hasThumbnail={post.hasThumbnail}
          version={post.lastCheckedAt}
          className="aspect-square w-full"
        />
        <div className="space-y-2 p-3">
          <p className="line-clamp-2 min-h-10 text-sm font-medium">
            {post.caption || 'Без подписи'}
          </p>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span
              className="inline-flex items-center gap-1.5"
              aria-label="Лайки"
            >
              <Heart className="size-4" aria-hidden />
              {formatCount(post.totalLikes)}
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              aria-label="Комментарии"
            >
              <MessageCircle className="size-4" aria-hidden />
              {formatCount(post.commentCount)}
            </span>
          </div>
          <Badge
            variant={post.notLikedCount > 0 ? 'outline' : 'secondary'}
            className="font-normal"
            title={
              post.partial
                ? `Выборка усечена: для ${post.unknownCount} пользователей лайк не подтверждён (статус «Неизвестно»).`
                : undefined
            }
          >
            {`${post.notLikedCount} не лайкнули из ${post.checked}`}
            {post.partial ? ' *' : ''}
          </Badge>
          {post.lastCheckedAt ? (
            <p className="text-xs text-muted-foreground">
              {`Проверено: ${formatCheckedAt(post.lastCheckedAt)}`}
            </p>
          ) : null}
        </div>
      </Link>

      {readOnly ? null : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute right-2 top-2 bg-background/70 opacity-0 backdrop-blur transition-opacity group-hover/post:opacity-100 focus-visible:opacity-100"
          onClick={() => onDelete(post.id)}
          aria-label="Удалить"
        >
          <Trash2 className="text-destructive" />
        </Button>
      )}

      {readOnly ? null : (
      <div className="border-t p-3">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onRemind}
          disabled={remind.isPending}
        >
          {remind.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Send />
          )}
          {remind.isPending ? 'Отправляю…' : 'Отправить напоминание'}
        </Button>
        {remind.isSuccess ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {`Отправлено: ${remind.data.recipients}`}
          </p>
        ) : null}
        {remind.isError ? (
          <p className="mt-2 text-xs text-destructive">{remind.error.message}</p>
        ) : null}
      </div>
      )}
    </Card>
  )
}
