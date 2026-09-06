import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Heart,
  HelpCircle,
  Loader2,
  MessageCircle,
  RefreshCw,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageContainer,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowNumberCell,
  TableRowNumberHead,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useInstagramModalStore } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import { isInstagramSessionExpired } from '@/entities/instagram'
import {
  formatCheckedAt,
  MonitoredPostTimeline,
  useMonitoredPost,
  useRefreshMonitoredPost,
  type MonitoredPostCommentItem,
  type MonitoredPostDetail,
  type MonitoredPostResultItem,
} from '@/entities/monitoring'

export function MonitoringPostPage() {
  const { t } = useTranslation()
  const params = useParams()
  const id = Number(params.id)
  const post = useMonitoredPost(id)
  const refresh = useRefreshMonitoredPost()
  const isAdmin = useHasPermission('monitoring.manage')
  const openInstagramModal = useInstagramModalStore((state) => state.setOpen)

  function onRefresh() {
    refresh.mutate(id, {
      onError: (error) => {
        if (isInstagramSessionExpired(error)) openInstagramModal(true)
      },
    })
  }

  const backLink = (
    // Reopens the posts modal on the monitoring dashboard (the list lives there).
    <Link
      to="/monitoring?posts=1"
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" />
      {t('monitoring.kSpisku')}
    </Link>
  )

  if (!Number.isInteger(id)) {
    return (
      <PageContainer title={t('monitoringPost.notFound')} back={backLink}>
        <p className="text-muted-foreground">
          {t('monitoring.postNeNaydenVozmozhno')}
        </p>
      </PageContainer>
    )
  }

  return (
    <PageContainer
      title={t('monitoringPost.title')}
      back={backLink}
      actions={
        isAdmin ? (
          <Button
            size="sm"
            onClick={onRefresh}
            disabled={refresh.isPending || post.isPending}
          >
            {refresh.isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
            {refresh.isPending ? t('monitoringPost.refreshing') : t('monitoringPost.refresh')}
          </Button>
        ) : undefined
      }
    >
      {refresh.isError ? (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {refresh.error.message}
        </p>
      ) : null}

      {post.isPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : post.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {post.error.message}
        </p>
      ) : (
        <>
          <MonitoredPostTimeline postId={post.data.id} />
          <ParticipantsSummary post={post.data} />
          <CommentsSummary post={post.data} />
        </>
      )}
    </PageContainer>
  )
}

// Collapsed participants row: shows "liked N of M" and opens the full
// per-account breakdown in a modal on click.
function ParticipantsSummary({ post }: { post: MonitoredPostDetail }) {
  const { t } = useTranslation()
  if (post.checked === 0) {
    return (
      <Card>
        <CardContent>
          <p className="py-6 text-center text-muted-foreground">
            {t('monitoring.netAktivnyhPolzovateleyDlya')}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left text-card-foreground ring-1 ring-foreground/10 shadow-sm transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex items-center gap-2.5">
            <Users className="size-5 text-muted-foreground" />
            <span className="font-medium">{t('monitoring.uchastniki')}</span>
          </span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Heart className="size-4 text-rose-500" />
              {post.likedCount} из {post.checked}
            </span>
            <ChevronRight className="size-4" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('monitoring.ktoPostavilLayk')}</DialogTitle>
        </DialogHeader>

        <CopyNonLikersButton results={post.results} postUrl={post.postUrl} />

        {post.partial ? (
          <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
            <TriangleAlert className="size-4 shrink-0" />
            Instagram отдаёт максимум {post.likersFetched} из {post.totalLikes}{' '}
            лайкнувших. Для {post.unknownCount} пользователей вне этой выборки лайк
            подтвердить нельзя — статус «Неизвестно», в список напоминания они не
            попадают.
          </p>
        ) : null}

        <div className="max-h-[60vh] overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableRowNumberHead />
                <TableHead>{t('fields.user')}</TableHead>
                <TableHead className="w-36 text-right">{t('monitoring.layk')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {post.results.map((item, index) => (
                <ParticipantRow key={item.id} item={item} number={index + 1} />
              ))}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// Collapsed comments row: shows "commented N of M" and opens the list of
// comments (who commented + what) in a modal on click.
function CommentsSummary({ post }: { post: MonitoredPostDetail }) {
  const { t } = useTranslation()
  if (post.checked === 0) return null

  // An account may leave several comments — count distinct commenters.
  const commentedCount = new Set(post.comments.map((c) => c.id)).size

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left text-card-foreground ring-1 ring-foreground/10 shadow-sm transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex items-center gap-2.5">
            <MessageCircle className="size-5 text-muted-foreground" />
            <span className="font-medium">{t('monitoring.comments')}</span>
          </span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <MessageCircle className="size-4 text-sky-500" />
              {commentedCount} из {post.checked}
            </span>
            <ChevronRight className="size-4" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('monitoring.ktoOstavilKommentariy')}</DialogTitle>
        </DialogHeader>

        <CopyNonCommentersButton
          results={post.results}
          comments={post.comments}
          postUrl={post.postUrl}
        />

        <div className="max-h-[60vh] overflow-y-auto">
          {post.comments.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              {t('monitoring.niktoIzPolzovateleyNe')}
            </p>
          ) : (
            <ul className="space-y-3">
              {post.comments.map((comment, index) => (
                <li
                  key={`${comment.id}-${index}`}
                  className="rounded-lg border bg-card/50 p-3"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">@{comment.username}</span>
                      {comment.fullName ? (
                        <span className="text-sm text-muted-foreground">
                          {comment.fullName}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatCheckedAt(comment.commentedAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-wrap break-words">
                    {comment.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const STATUS_META: Record<
  MonitoredPostResultItem['status'],
  { labelKey: string; icon: typeof Check; className: string }
> = {
  liked: {
    labelKey: 'monitoringPost.liked',
    icon: Check,
    className: 'text-foreground',
  },
  not_liked: {
    labelKey: 'monitoringPost.notLiked',
    icon: X,
    className: 'text-muted-foreground',
  },
  unknown: {
    labelKey: 'monitoringPost.unknown',
    icon: HelpCircle,
    className: 'text-amber-600 dark:text-amber-400',
  },
}

function ParticipantRow({
  item,
  number,
}: {
  item: MonitoredPostResultItem
  number: number
}) {
  const { t } = useTranslation()
  const meta = STATUS_META[item.status]
  const Icon = meta.icon
  return (
    <TableRow>
      {/* Список не разбит на страницы, поэтому номер и есть позиция в нём. */}
      <TableRowNumberCell>{number}</TableRowNumberCell>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">@{item.username}</span>
          {item.fullName ? (
            <span className="text-sm text-muted-foreground">
              {item.fullName}
            </span>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Badge
          variant={item.status === 'liked' ? 'secondary' : 'outline'}
          className={cn('font-normal', meta.className)}
        >
          <Icon />
          {t(meta.labelKey)}
        </Badge>
      </TableCell>
    </TableRow>
  )
}

const COPY_FEEDBACK_MS = 2000

// Ключи перевода: напоминание уходит коллегам на языке того, кто его копирует.
const REMINDER_GREETING_KEY = 'monitoringPost.reminderGreeting'
const REMINDER_LIKE_REQUEST_KEY = 'monitoringPost.reminderLike'
const REMINDER_COMMENT_REQUEST_KEY = 'monitoringPost.reminderComment'

// Ready-to-send reminder: greeting, post link, request line, then a numbered
// list of the given full names.
function formatReminderMessage(
  postUrl: string,
  request: string,
  names: string[],
  greeting: string,
): string {
  const list = names.map((name, index) => `${index + 1}) ${name}`).join('\n')
  return `${greeting}\n\n${postUrl}\n\n${request}\n${list}`
}

// Copies a numbered ФИО list to the clipboard with a short "Скопировано"
// confirmation and a note when accounts were skipped for a missing ФИО.
function CopyReminderButton({
  count,
  skippedCount,
  idleLabel,
  buildText,
}: {
  count: number
  skippedCount: number
  idleLabel: string
  buildText: () => string
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [copied])

  function onCopy() {
    void navigator.clipboard?.writeText(buildText()).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Button
        variant="outline"
        size="sm"
        onClick={onCopy}
        disabled={count === 0}
        className="self-start"
      >
        {copied ? <Check className="text-foreground" /> : <Copy />}
        {copied ? t('monitoringPost.copied') : idleLabel}
      </Button>
      {skippedCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          {skippedCount} без ФИО — не вошли в список.
        </p>
      ) : null}
    </div>
  )
}

// Reminder list of accounts that CONFIRMED did NOT like the post. "unknown"
// accounts are excluded — they may have liked beyond Instagram's ~100-liker
// window, so we must not accuse them. Accounts without a ФИО are skipped too.
function CopyNonLikersButton({
  results,
  postUrl,
}: {
  results: MonitoredPostResultItem[]
  postUrl: string
}) {
  const { t } = useTranslation()
  const nonLikers = results.filter((item) => item.status === 'not_liked')
  const named = nonLikers
    .filter((item) => item.fullName?.trim())
    .map((item) => item.fullName!.trim())

  return (
    <CopyReminderButton
      count={named.length}
      skippedCount={nonLikers.length - named.length}
      idleLabel={t('monitoringPost.copyNonLikers', { count: named.length })}
      buildText={() =>
        formatReminderMessage(postUrl, t(REMINDER_LIKE_REQUEST_KEY), named, t(REMINDER_GREETING_KEY))
      }
    />
  )
}

// Reminder list of accounts that did NOT leave a comment. Accounts without a
// ФИО are skipped — a username is not a real name.
function CopyNonCommentersButton({
  results,
  comments,
  postUrl,
}: {
  results: MonitoredPostResultItem[]
  comments: MonitoredPostCommentItem[]
  postUrl: string
}) {
  const { t } = useTranslation()
  const commentedIds = new Set(comments.map((comment) => comment.id))
  const nonCommenters = results.filter((item) => !commentedIds.has(item.id))
  const named = nonCommenters
    .filter((item) => item.fullName?.trim())
    .map((item) => item.fullName!.trim())

  return (
    <CopyReminderButton
      count={named.length}
      skippedCount={nonCommenters.length - named.length}
      idleLabel={t('monitoringPost.copyNonCommenters', { count: named.length })}
      buildText={() =>
        formatReminderMessage(postUrl, t(REMINDER_COMMENT_REQUEST_KEY), named, t(REMINDER_GREETING_KEY))
      }
    />
  )
}
