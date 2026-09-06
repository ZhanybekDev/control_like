import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Heart, Loader2, MessageCircle, Send, Trash2 } from 'lucide-react'
import { Button, Card } from '@/shared/ui'
import {
  formatCheckedAt,
  formatCommentsOutcome,
  formatCount,
  formatRemindResult,
  isCommentsOutcomeProblem,
} from '../lib/format'
import {
  useRemindMonitoredPost,
  useRemindPostComments,
} from '../model/mutations'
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
  const { t } = useTranslation()
  const remind = useRemindMonitoredPost()
  const remindComments = useRemindPostComments()
  const busy = remind.isPending || remindComments.isPending

  function onRemind() {
    if (busy) return
    if (
      window.confirm(
        t('monitoring.remindAllConfirm'),
      )
    ) {
      remind.mutate(post.id)
    }
  }

  function onRemindComments() {
    if (busy) return
    if (
      window.confirm(
        t('monitoring.remindCommentersConfirm'),
      )
    ) {
      remindComments.mutate(post.id)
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
            {post.caption || t('monitoring.noCaption')}
          </p>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span
              className="inline-flex items-center gap-1.5"
              aria-label={t('monitoring.likes')}
            >
              <Heart className="size-4" aria-hidden />
              {formatCount(post.totalLikes)}
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              aria-label={t('monitoring.comments')}
            >
              <MessageCircle className="size-4" aria-hidden />
              {formatCount(post.commentCount)}
            </span>
          </div>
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
          aria-label={t('common.delete')}
        >
          <Trash2 className="text-destructive" />
        </Button>
      )}

      {readOnly ? null : (
      <div className="space-y-2 border-t p-3">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onRemind}
          disabled={busy}
        >
          {remind.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Send />
          )}
          {remind.isPending ? t('checkin.sending') : t('monitoring.sendReminder')}
        </Button>
        {remind.isSuccess ? (
          <p
            className={
              remind.data.failed > 0
                ? 'text-xs text-destructive'
                : 'text-xs text-muted-foreground'
            }
          >
            {formatRemindResult(remind.data)}
          </p>
        ) : null}
        {remind.isError ? (
          <p className="text-xs text-destructive">{remind.error.message}</p>
        ) : null}

        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onRemindComments}
          disabled={busy}
        >
          {remindComments.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <MessageCircle />
          )}
          {remindComments.isPending
            ? t('checkin.sending')
            : t('monitoring.remindComment')}
        </Button>
        {remindComments.isSuccess ? (
          <p
            className={
              isCommentsOutcomeProblem(remindComments.data)
                ? 'text-xs text-destructive'
                : 'text-xs text-muted-foreground'
            }
          >
            {formatCommentsOutcome(remindComments.data)}
          </p>
        ) : null}
        {remindComments.isError ? (
          <p className="text-xs text-destructive">
            {remindComments.error.message}
          </p>
        ) : null}
      </div>
      )}
    </Card>
  )
}
