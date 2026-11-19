import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, Loader2, Plus, Video } from 'lucide-react'
import { useNotices } from '@/entities/mandatory-notice'
import { useHasPermission } from '@/entities/session'
import { cn } from '@/shared/lib'
import { Badge, Button, PageContainer, Progress } from '@/shared/ui'
import { CreateNoticeDialog } from './create-notice-dialog'
import { NoticeDetailSheet } from './notice-detail-sheet'
import { ZoomSettingsDialog } from './zoom-settings-dialog'

/**
 * Обязательные уведомления: все отправленные, с тем, сколько получателей
 * нажали «Сделал». Нажатие на уведомление — отчёт: кто принял, кто нет, с
 * копированием списков. Создать — по праву `notices.manage`.
 */
export function NoticesPage() {
  const { t, i18n } = useTranslation()
  const canManage = useHasPermission('notices.manage')
  const { data: notices, isPending, error } = useNotices()
  const [creating, setCreating] = useState(false)
  const [opened, setOpened] = useState<number | null>(null)
  const [zoomOpen, setZoomOpen] = useState(false)

  return (
    <PageContainer
      title={t('notices.title')}
      description={t('notices.subtitle')}
      actions={
        canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setZoomOpen(true)}>
              <Video />
              {t('notices.zoom.action')}
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus />
              {t('notices.create.action')}
            </Button>
          </div>
        ) : null
      }
    >
      {isPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : notices.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center text-muted-foreground">
          <BellRing className="size-8" />
          <p className="text-sm">{t('notices.empty')}</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {notices.map((notice) => {
            const percent =
              notice.total === 0
                ? 0
                : Math.round((notice.acked / notice.total) * 100)
            return (
              <li key={notice.id}>
                <button
                  type="button"
                  onClick={() => setOpened(notice.id)}
                  className={cn(
                    'flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40',
                    notice.archivedAt !== null && 'opacity-60',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 break-words font-medium">
                      {notice.title}
                    </p>
                    {notice.archivedAt !== null ? (
                      <Badge variant="outline">{t('notices.archived')}</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {new Date(notice.createdAt).toLocaleDateString(
                      i18n.language,
                    )}
                    {notice.positions.length > 0
                      ? ` · ${t('notices.positionsCount', { count: notice.positions.length })}`
                      : null}
                    {notice.accountIds.length > 0
                      ? ` · ${t('notices.peopleCount', { count: notice.accountIds.length })}`
                      : null}
                  </p>
                  <div className="mt-auto space-y-1.5">
                    <Progress value={percent} aria-label={notice.title} />
                    <p className="text-sm tabular-nums">
                      {t(
                        notice.kind === 'zoom'
                          ? 'notices.zoomProgress'
                          : notice.pssiRoster
                            ? 'notices.rosterProgress'
                            : 'notices.progress',
                        {
                          acked: notice.acked,
                          total: notice.total,
                          mismatched: notice.mismatched,
                        },
                      )}
                    </p>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {canManage ? (
        <>
          <ZoomSettingsDialog open={zoomOpen} onOpenChange={setZoomOpen} />
          <CreateNoticeDialog open={creating} onOpenChange={setCreating} />
        </>
      ) : null}
      <NoticeDetailSheet
        noticeId={opened}
        canManage={canManage}
        onClose={() => setOpened(null)}
      />
    </PageContainer>
  )
}
