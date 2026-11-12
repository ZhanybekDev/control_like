import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, ExternalLink, Loader2, Share2 } from 'lucide-react'
import {
  recipientsText,
  useArchiveNotice,
  useNoticeDetail,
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
  const copy = useCopyText()
  const [confirming, setConfirming] = useState(false)

  const { acked, waiting } = useMemo(() => {
    const recipients = data?.recipients ?? []
    return {
      acked: recipients.filter((person) => person.ackedAt !== null),
      waiting: recipients.filter((person) => person.ackedAt === null),
    }
  }, [data])

  const notice = data?.notice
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
              {person.ackedAt !== null ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {new Date(person.ackedAt).toLocaleString(i18n.language, {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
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
              ? t('notices.detail.summary', {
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
              {notice.body !== '' ? (
                <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border p-3 text-sm">
                  {notice.body}
                </p>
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
                    {t('notices.detail.waiting', { count: waiting.length })}
                  </TabsTrigger>
                  <TabsTrigger value="acked" className="flex-1">
                    {t('notices.detail.acked', { count: acked.length })}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="waiting" className="flex min-h-0 flex-1 flex-col">
                  {list(waiting, t('notices.detail.waitingHeading'))}
                </TabsContent>
                <TabsContent value="acked" className="flex min-h-0 flex-1 flex-col">
                  {list(acked, t('notices.detail.ackedHeading'))}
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
