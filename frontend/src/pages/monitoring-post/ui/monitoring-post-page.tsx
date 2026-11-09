import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  MessageCircle,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageContainer,
} from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import {
  formatCheckedAt,
  useMonitoredPost,
  useRefreshMonitoredPost,
  type MonitoredPostAccountItem,
  type MonitoredPostDetail,
} from '@/entities/monitoring'

export function MonitoringPostPage() {
  const { t } = useTranslation()
  const params = useParams()
  const id = Number(params.id)
  const post = useMonitoredPost(id)
  const refresh = useRefreshMonitoredPost()
  const isAdmin = useHasPermission('monitoring.manage')

  // Обновление идёт только через официальный API: его ошибки (нет токена,
  // лимит, недействительный токен) показываются текстом над данными, диалог
  // cookie-сессии к ним отношения не имеет.
  function onRefresh() {
    refresh.mutate(id)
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
        <CommentsSummary post={post.data} />
      )}
    </PageContainer>
  )
}

// Collapsed comments row: shows "commented N of M" and opens the list of
// comments (who commented + what) in a modal on click.
function CommentsSummary({ post }: { post: MonitoredPostDetail }) {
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

  // Пустой снимок без проверки — «нет данных», а не «никто не написал».
  if (post.commentsCheckedAt === null) {
    return (
      <Card>
        <CardContent>
          <p className="flex items-center justify-center gap-2 py-6 text-center text-muted-foreground">
            <MessageCircle className="size-4 shrink-0" />
            {t('monitoring.commentsNotChecked')}
          </p>
        </CardContent>
      </Card>
    )
  }

  // An account may leave several comments — count distinct commenters.
  const commentedCount = new Set(post.comments.map((c) => c.id)).size

  return (
    <div className="space-y-1.5">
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
            nonCommenters={post.nonCommenters}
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
      <p className="px-1 text-xs text-muted-foreground">
        {t('monitoring.commentsCheckedAt', {
          date: formatCheckedAt(post.commentsCheckedAt),
        })}
      </p>
    </div>
  )
}

const COPY_FEEDBACK_MS = 2000

// Ключи перевода: напоминание уходит коллегам на языке того, кто его копирует.
const REMINDER_GREETING_KEY = 'monitoringPost.reminderGreeting'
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

// Reminder list of accounts that did NOT leave a comment — the server's list,
// the same one the bot and the Telegram reminder use. Accounts without a ФИО
// are skipped — a username is not a real name.
function CopyNonCommentersButton({
  nonCommenters,
  postUrl,
}: {
  nonCommenters: MonitoredPostAccountItem[]
  postUrl: string
}) {
  const { t } = useTranslation()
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
