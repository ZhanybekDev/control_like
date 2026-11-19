import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Lock, LockOpen, MapPin, Trash2, TriangleAlert } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { useIntlLocale } from '@/shared/i18n'
import { toDisplayDate } from '@/shared/lib'
import { Badge, Button, ConfirmDialog } from '@/shared/ui'
import { useNameLabels } from '@/entities/config-option'
import {
  isCaseOpenError,
  useDeleteVideoMedia,
  useSetVideoCaseClosed,
  videoReportAddress,
  videoReportMapUrl,
  videoReportTime,
  VideoReportClip,
  type AdminVideoReportView,
} from '@/entities/video-report'

/**
 * Видео выезда для руководства: кто, когда, где, по какому делу. Показывается
 * в списке «Видеоотчёты» и в панели карты выездов.
 *
 * Кнопки — по правам роли, но решает сервер: `manage` закрывает и открывает
 * дело (меняются все его видео), `delete` удаляет само видео — только у
 * закрытого дела. Строка выезда после удаления остаётся с пометкой.
 */
export function VideoReportItem({
  report,
  canManage,
  canDelete,
}: {
  report: AdminVideoReportView
  canManage: boolean
  canDelete: boolean
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const labels = useNameLabels()
  const setClosed = useSetVideoCaseClosed()
  const deleteMedia = useDeleteVideoMedia()
  const [confirming, setConfirming] = useState(false)

  const closed = report.caseClosedAt !== null
  const mediaPresent = report.mediaDeletedAt === null

  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <VideoReportClip report={report} scope="all" />

      <div className="space-y-1 text-sm">
        <p className="font-medium break-words">{report.fullName}</p>
        <p className="text-muted-foreground break-words">{labels.subdivision(report.pssiName)}</p>
        <p className="tabular-nums">
          {toDisplayDate(report.workDate)}, {videoReportTime(report.startedAt, locale)}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium break-all">
          {t('videoReports.caseNumber', { number: report.caseNumber })}
        </span>
        {closed ? (
          <Badge variant="secondary">
            <Lock aria-hidden />
            {t('videoReports.page.caseClosed')}
          </Badge>
        ) : null}
      </div>

      <div className="space-y-1 text-sm">
        <p className="flex items-start gap-2 break-words">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {videoReportAddress(report, labels.region)}
        </p>
        <a
          href={videoReportMapUrl(report.latitude, report.longitude)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          <ExternalLink className="size-4" aria-hidden />
          {t('videoReports.page.mapWithAccuracy', { accuracy: report.accuracyM })}
        </a>
      </div>

      {setClosed.error ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {requestFailureText(setClosed.error, t)}
        </p>
      ) : null}

      {canManage || canDelete ? (
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          {canManage ? (
            <Button
              variant="outline"
              size="sm"
              disabled={setClosed.isPending}
              aria-busy={setClosed.isPending}
              onClick={() => setClosed.mutate({ caseId: report.caseId, closed: !closed })}
            >
              {closed ? <LockOpen /> : <Lock />}
              {closed ? t('videoReports.page.openCase') : t('videoReports.page.closeCase')}
            </Button>
          ) : null}
          {canDelete && mediaPresent ? (
            <Button
              variant="destructive"
              size="sm"
              disabled={!closed}
              onClick={() => {
                deleteMedia.reset()
                setConfirming(true)
              }}
            >
              <Trash2 />
              {t('videoReports.page.deleteVideo')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canDelete && mediaPresent && !closed ? (
        <p className="text-xs text-muted-foreground">{t('videoReports.page.deleteNeedsClosed')}</p>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!deleteMedia.isPending) setConfirming(open)
        }}
        title={t('videoReports.page.deleteTitle')}
        description={t('videoReports.page.deleteDescription', { number: report.caseNumber })}
        actionLabel={deleteMedia.isPending ? t('common.deleting') : t('videoReports.page.deleteVideo')}
        pending={deleteMedia.isPending}
        error={
          deleteMedia.error
            ? isCaseOpenError(deleteMedia.error)
              ? t('videoReports.page.deleteCaseOpen')
              : requestFailureText(deleteMedia.error, t)
            : null
        }
        onConfirm={() =>
          deleteMedia.mutate({ id: report.id }, { onSuccess: () => setConfirming(false) })
        }
      />
    </article>
  )
}
