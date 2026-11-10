import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Clapperboard, Loader2, MessageCircle, Trash2 } from 'lucide-react'
import { Button, Card } from '@/shared/ui'
import { cn } from '@/shared/lib'
import {
  formatCheckedAt,
  formatCommentsOutcome,
  formatCount,
  isCommentsOutcomeProblem,
} from '../lib/format'
import { useRemindPostComments } from '../model/mutations'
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
  const remindComments = useRemindPostComments()

  function onRemindComments() {
    if (remindComments.isPending) return
    if (
      window.confirm(
        t('monitoring.remindCommentersConfirm'),
      )
    ) {
      remindComments.mutate(post.id)
    }
  }

  const isReel = post.mediaType === 'reel'

  return (
    // Посты и Reels в общей ленте различаются цветом карточки с первого
    // взгляда: пост — светлая нейтральная, Reels — оранжевая. Тема тёмная,
    // поэтому это оттенки поверх фона, а не сплошной белый: кнопки и подписи
    // внутри рассчитаны на тёмную подложку.
    <Card
      data-media-type={post.mediaType}
      className={cn(
        'group/post relative gap-0 py-0 ring-2',
        isReel
          ? 'bg-orange-500/15 ring-orange-500/60'
          : 'bg-white/10 ring-white/40',
      )}
    >
      <Link to={`/monitoring/${post.id}`} className="block">
        <MonitoredThumbnail
          id={post.id}
          hasThumbnail={post.hasThumbnail}
          className="aspect-square w-full"
        />
        {/* В общей ленте Reels отличает значок, как в сетке профиля Instagram. */}
        {isReel ? (
          <span
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-orange-500 px-1.5 py-0.5 text-xs font-semibold text-white shadow"
            role="img"
            aria-label="Reels"
          >
            <Clapperboard className="size-3.5" aria-hidden />
            Reels
          </span>
        ) : null}
        <div className="space-y-2 p-3">
          <p className="line-clamp-2 min-h-10 text-sm font-medium">
            {post.caption || t('monitoring.noCaption')}
          </p>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span
              className="inline-flex items-center gap-1.5"
              aria-label={t('monitoring.comments')}
            >
              <MessageCircle className="size-4" aria-hidden />
              {formatCount(post.commentCount)}
            </span>
          </div>
          {post.commentsCheckedAt ? (
            <p className="text-xs text-muted-foreground">
              {t('monitoring.commentsCheckedAt', {
                date: formatCheckedAt(post.commentsCheckedAt),
              })}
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
      <div
        className={cn(
          'space-y-2 border-t p-3',
          isReel ? 'border-orange-500/40' : 'border-white/20',
        )}
      >
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={onRemindComments}
          disabled={remindComments.isPending}
        >
          {remindComments.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <MessageCircle />
          )}
          {remindComments.isPending
            ? t('monitoring.sending')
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
