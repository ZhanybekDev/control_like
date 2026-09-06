import { Heart, Loader2, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent } from '@/shared/ui'
import { formatCheckedAt, formatCount } from '../lib/format'
import { useMonitoredPostHistory } from '../model/queries'
import type { MonitoredPostHistoryItem } from '../model/types'

export function MonitoredPostTimeline({ postId }: { postId: number }) {
  const { t } = useTranslation()
  const history = useMonitoredPostHistory(postId)

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{t('monitoring.istoriyaLaykov')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('monitoring.kakMenyalosObscheeChislo')}
          </p>
        </div>

        {history.isPending ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : history.isError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {history.error.message}
          </p>
        ) : history.data.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">
            {t('monitoring.istoriyaPoyavitsyaPoslePervogo')}
          </p>
        ) : (
          <ol className="relative">
            {/* Newest first, so the latest update sits at the top. */}
            {[...history.data].reverse().map((item, index, items) => (
              <TimelineItem
                key={item.id}
                item={item}
                isLast={index === items.length - 1}
              />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}

function TimelineItem({
  item,
  isLast,
}: {
  item: MonitoredPostHistoryItem
  isLast: boolean
}) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!isLast ? (
        <span
          className="absolute left-[6px] top-4 h-full w-px bg-border"
          aria-hidden
        />
      ) : null}
      <span
        className="relative z-10 mt-1.5 size-3.5 shrink-0 rounded-full border-2 border-primary bg-background"
        aria-hidden
      />
      <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground">
            {formatCheckedAt(item.capturedAt)}
          </p>
          <p className="inline-flex items-center gap-1.5 text-sm font-medium">
            <Heart className="size-4 text-muted-foreground" aria-hidden />
            {formatCount(item.totalLikes)}
          </p>
        </div>
        <DeltaBadge delta={item.delta} />
      </div>
    </li>
  )
}

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) {
    return (
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        старт
      </span>
    )
  }

  if (delta === 0) {
    return <span className="text-xs text-muted-foreground">±0</span>
  }

  const positive = delta > 0
  return (
    <span
      className={
        positive
          ? 'inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground'
          : 'inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive'
      }
    >
      {positive ? (
        <TrendingUp className="size-3.5" aria-hidden />
      ) : (
        <TrendingDown className="size-3.5" aria-hidden />
      )}
      {positive ? '+' : '−'}
      {formatCount(Math.abs(delta))}
    </span>
  )
}
