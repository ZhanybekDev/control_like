import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, ExternalLink, FileJson, Loader2, RefreshCw, Share2 } from 'lucide-react'
import {
  noticesApi,
  recipientsText,
  useArchiveNotice,
  useNoticeDetail,
  useRefreshZoomReport,
  type NoticeRecipient,
} from '@/entities/mandatory-notice'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useCopyText,
} from '@/shared/ui'

/**
 * Отчёт по уведомлению: кто нажал «Сделал», а кто нет. Каждый список можно
 * скопировать текстом (ФИО, должность, подразделение, телефон) или
 * отправить через «Поделиться» телефона — в Telegram, WhatsApp и куда угодно.
 *
 * Zoom-встреча: «Зашли / Не зашли» по отчёту Zoom. Пока отчёта нет, это
 * сказано прямо, а перешедшие по личной ссылке помечены — но в «Зашли» не
 * попадают: переход ещё не присутствие.
 */
export function NoticeDetailSheet({
  noticeId,
  canManage,
  onClose,
}: {
  noticeId: number | null
  canManage: boolean
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { data, isPending, error } = useNoticeDetail(noticeId)
  const archive = useArchiveNotice()
  const refresh = useRefreshZoomReport()
  const copy = useCopyText()
  const [confirming, setConfirming] = useState(false)

  const notice = data?.notice
  const isZoom = notice?.kind === 'zoom'
  const { acked, waiting } = useMemo(() => {
    const recipients = data?.recipients ?? []
    const done = (person: NoticeRecipient): boolean =>
      isZoom ? person.attended === true : person.ackedAt !== null
    return {
      acked: recipients.filter(done),
      waiting: recipients.filter((person) => !done(person)),
    }
  }, [data, isZoom])
  const labels = isZoom
    ? {
        summary: 'notices.detail.zoomSummary',
        waiting: 'notices.detail.zoomWaiting',
        acked: 'notices.detail.zoomJoined',
        waitingHeading: 'notices.detail.zoomWaitingHeading',
        ackedHeading: 'notices.detail.zoomJoinedHeading',
      }
    : notice?.pssiRoster
      ? {
          summary: 'notices.detail.rosterSummary',
          waiting: 'notices.detail.rosterWaiting',
          acked: 'notices.detail.rosterAnswered',
          waitingHeading: 'notices.detail.rosterWaitingHeading',
          ackedHeading: 'notices.detail.rosterAnsweredHeading',
        }
      : {
          summary: 'notices.detail.summary',
          waiting: 'notices.detail.waiting',
          acked: 'notices.detail.acked',
          waitingHeading: 'notices.detail.waitingHeading',
          ackedHeading: 'notices.detail.ackedHeading',
        }
  const time = (iso: string): string =>
    new Date(iso).toLocaleString(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  const textOf = (heading: string, people: NoticeRecipient[]): string =>
    recipientsText(
      `${notice?.title ?? ''}\n${heading}`,
      people,
      t('org.noName'),
    )
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  const list = (people: NoticeRecipient[], heading: string) => (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={people.length === 0}
          onClick={() => copy(textOf(heading, people), t('notices.detail.copied'))}
        >
          <Copy />
          {t('notices.detail.copy')}
        </Button>
        {canShare ? (
          <Button
            size="sm"
            variant="outline"
            disabled={people.length === 0}
            onClick={() => {
              void navigator
                .share({ text: textOf(heading, people) })
                .catch(() => undefined)
            }}
          >
            <Share2 />
            {t('notices.detail.share')}
          </Button>
        ) : null}
      </div>
      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('notices.detail.nobody')}
        </p>
      ) : (
        <ol
          aria-label={heading}
          className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1"
        >
          {people.map((person, index) => (
            <li
              key={person.accountId}
              className="flex gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/50"
            >
              <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                {index + 1}.
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {person.fullName ?? t('org.noName')}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[person.position, person.pssiName]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {person.rosterChangesAt !== null && noticeId !== null ? (
                <a
                  href={noticesApi.rosterChangesUrl(noticeId, person.accountId)}
                  download
                  aria-label={t('notices.detail.rosterChanges', {
                    name: person.fullName ?? t('org.noName'),
                  })}
                  title={t('notices.detail.rosterChanges', {
                    name: person.fullName ?? t('org.noName'),
                  })}
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-3"
                >
                  <FileJson />
                </a>
              ) : null}
              {person.answer !== null ? (
                <span
                  className={
                    person.answer === 'mismatch'
                      ? 'shrink-0 text-xs font-medium text-amber-600 dark:text-amber-400'
                      : 'shrink-0 text-xs text-muted-foreground'
                  }
                >
                  {t(`notices.detail.answers.${person.answer}`)}
                </span>
              ) : null}
              {person.ackedAt !== null ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {time(person.ackedAt)}
                </span>
              ) : isZoom && person.attended !== true && person.clickedAt !== null ? (
                <span className="shrink-0 text-xs text-amber-600">
                  {t('notices.detail.clicked')}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  )

  return (
    <Sheet open={noticeId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="break-words pr-6">{notice?.title}</SheetTitle>
          <SheetDescription>
            {notice
              ? t(labels.summary, {
                  acked: notice.acked,
                  total: notice.total,
                })
              : null}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4">
          {isPending ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ) : notice ? (
            <>
              {notice.pssiRoster ? (
                <p className="text-sm">
                  {t('notices.detail.mismatchSummary', {
                    count: notice.mismatched,
                  })}
                </p>
              ) : null}
              {notice.body !== '' ? (
                <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border p-3 text-sm">
                  {notice.body}
                </p>
              ) : null}
              {isZoom ? (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  {notice.startsAt !== null && notice.endsAt !== null ? (
                    <p>
                      {t('notices.detail.zoomTime', {
                        from: time(notice.startsAt),
                        to: new Date(notice.endsAt).toLocaleTimeString(i18n.language, {
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                      })}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground">
                    {notice.zoomReportAt === null
                      ? t('notices.detail.zoomNoReport', { clicked: notice.clicked })
                      : t('notices.detail.zoomReportAt', { at: time(notice.zoomReportAt) })}
                  </p>
                  {notice.zoomReportError !== null ? (
                    <p role="alert" className="text-destructive">
                      {t('notices.detail.zoomReportError', { error: notice.zoomReportError })}
                    </p>
                  ) : null}
                  {refresh.error ? (
                    <p role="alert" className="text-destructive">
                      {refresh.error.message}
                    </p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {t('notices.detail.zoomSharedLink')}
                  </p>
                  {canManage ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={refresh.isPending}
                      onClick={() => refresh.mutate(notice.id)}
                    >
                      <RefreshCw className={refresh.isPending ? 'animate-spin' : undefined} />
                      {t('notices.detail.zoomRefresh')}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {notice.linkUrl !== null ? (
                <a
                  href={notice.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 break-all text-sm text-primary underline-offset-4 hover:underline"
                >
                  <ExternalLink className="size-4 shrink-0" />
                  {notice.linkUrl}
                </a>
              ) : null}
              {notice.positions.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('notices.detail.positions', {
                    list: notice.positions.join(', '),
                  })}
                </p>
              ) : null}
              {notice.accountIds.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('notices.peopleCount', { count: notice.accountIds.length })}
                </p>
              ) : null}
              <Tabs
                defaultValue="waiting"
                className="flex min-h-0 flex-1 flex-col"
              >
                <TabsList className="w-full">
                  <TabsTrigger value="waiting" className="flex-1">
                    {t(labels.waiting, { count: waiting.length })}
                  </TabsTrigger>
                  <TabsTrigger value="acked" className="flex-1">
                    {t(labels.acked, { count: acked.length })}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="waiting" className="flex min-h-0 flex-1 flex-col">
                  {list(waiting, t(labels.waitingHeading))}
                </TabsContent>
                <TabsContent value="acked" className="flex min-h-0 flex-1 flex-col">
                  {list(acked, t(labels.ackedHeading))}
                </TabsContent>
              </Tabs>
              {canManage && notice.archivedAt === null ? (
                <Button
                  variant="outline"
                  className="text-destructive"
                  onClick={() => setConfirming(true)}
                >
                  {t('notices.detail.archive')}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('notices.detail.archiveTitle')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t('notices.detail.archiveDescription')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (noticeId !== null) archive.mutate(noticeId)
                }}
              >
                {t('notices.detail.archive')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  )
}
