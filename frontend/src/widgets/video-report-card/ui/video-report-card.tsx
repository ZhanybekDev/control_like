import { useTranslation } from 'react-i18next'
import { CheckCircle2, Loader2, TriangleAlert, Video } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { useIntlLocale } from '@/shared/i18n'
import { Button, Card, CardContent, CardHeader, CardTitle, Progress } from '@/shared/ui'
import { useNameLabels } from '@/entities/config-option'
import {
  useMyVideoDay,
  videoReportAddress,
  videoReportTime,
  VideoReportClip,
  type VideoReportView,
} from '@/entities/video-report'
import { RecordVideoReportDialog } from '@/features/record-video-report'

const PERCENT = 100

/**
 * КПД судисполнителя на Главной: выезды за сегодня видеоотчётами.
 *
 * Счёт «N из цели» — главное: день сдан уже с первого видео, но неполный день
 * виден числом. Цель приходит с сервера, а не из кода фронта: поменяют её там
 * — карточка не отстанет.
 */
export function VideoReportCard() {
  const { t } = useTranslation()
  const today = useMyVideoDay()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Video className="size-4" />
          {today.data
            ? t('videoReports.card.title', {
                count: today.data.reports.length,
                target: today.data.target,
              })
            : t('videoReports.card.titleLoading')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {today.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('common.loading')}
          </p>
        ) : null}

        {today.isError ? (
          <div className="space-y-2">
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {requestFailureText(today.error, t)}
            </p>
            <Button variant="outline" size="sm" onClick={() => void today.refetch()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : null}

        {today.data ? (
          <>
            <Progress
              value={Math.min(PERCENT, (today.data.reports.length / today.data.target) * PERCENT)}
              aria-label={t('videoReports.card.progressLabel')}
            />
            {today.data.reports.length >= today.data.target ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-primary" />
                {t('videoReports.card.targetReached')}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {today.data.reports.length === 0
                  ? t('videoReports.card.hintEmpty')
                  : t('videoReports.card.hintMore')}
              </p>
            )}
            {today.data.reports.length > 0 ? (
              <ul className="grid gap-4 sm:grid-cols-2">
                {today.data.reports.map((report) => (
                  <li key={report.id}>
                    <TodayReport report={report} />
                  </li>
                ))}
              </ul>
            ) : null}
            <RecordVideoReportDialog
              trigger={
                <Button className="w-full">
                  <Video className="size-4" />
                  {t('videoReports.card.record')}
                </Button>
              }
            />
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}

function TodayReport({ report }: { report: VideoReportView }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const labels = useNameLabels()

  return (
    <article className="space-y-2">
      <VideoReportClip report={report} scope="mine" />
      <div className="text-sm">
        <p className="font-medium">
          <span className="tabular-nums">{videoReportTime(report.startedAt, locale)}</span>
          {' · '}
          {t('videoReports.caseNumber', { number: report.caseNumber })}
        </p>
        <p className="break-words text-muted-foreground">
          {videoReportAddress(report, labels.region)}
        </p>
      </div>
    </article>
  )
}
