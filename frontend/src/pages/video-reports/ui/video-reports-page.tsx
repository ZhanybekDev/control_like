import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Loader2, TriangleAlert } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { Button, PageContainer } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import {
  ADMIN_VIDEO_REPORTS_PAGE_SIZE,
  useAdminVideoReports,
  type VideoReportFilterFields,
} from '@/entities/video-report'
import { VideoReportFilters, videoReportsToday } from '@/features/filter-video-reports'
import { VideoReportItem } from '@/widgets/video-report-item'

/**
 * «Видеоотчёты» — видео выездов судисполнителей для руководства
 * (`videoReports.view`). По умолчанию — сегодняшний день по Бишкеку; день
 * можно стереть, чтобы найти дело за всё время.
 *
 * Список постраничный и листается на сервере: за день видео бывает под две
 * тысячи, и одним ответом с постерами страница бы не справилась.
 */
export function VideoReportsPage() {
  const { t } = useTranslation()
  const canManage = useHasPermission('videoReports.manage')
  const canDelete = useHasPermission('videoReports.delete')

  const [fields, setFields] = useState<VideoReportFilterFields>(() => ({
    day: videoReportsToday(),
    pssi: '',
    caseNumber: '',
  }))
  const [page, setPage] = useState(0)

  const filters = useMemo(
    () => ({
      ...fields,
      limit: ADMIN_VIDEO_REPORTS_PAGE_SIZE,
      offset: page * ADMIN_VIDEO_REPORTS_PAGE_SIZE,
    }),
    [fields, page],
  )
  const list = useAdminVideoReports(filters)

  const total = list.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_VIDEO_REPORTS_PAGE_SIZE))
  const items = list.data?.items ?? []

  return (
    <PageContainer title={t('videoReports.page.title')} description={t('videoReports.page.description')}>
      <VideoReportFilters
        value={fields}
        onChange={(next) => {
          setFields(next)
          setPage(0)
        }}
      />

      {list.isPending ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {t('common.loading')}
        </p>
      ) : null}

      {list.isError ? (
        <div className="space-y-2">
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {requestFailureText(list.error, t)}
          </p>
          <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : null}

      {list.data && items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('videoReports.page.empty')}</p>
      ) : null}

      {items.length > 0 ? (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy={list.isPlaceholderData}>
            {items.map((report) => (
              <li key={report.id} className="flex">
                <VideoReportItem report={report} canManage={canManage} canDelete={canDelete} />
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              {t('ui.pagination.range', {
                from: filters.offset + 1,
                to: filters.offset + items.length,
                total,
              })}
            </span>
            <div className="flex items-center gap-2">
              <span>{t('ui.pagination.page', { page: page + 1, pageCount })}</span>
              <Button
                size="icon-sm"
                variant="outline"
                aria-label={t('ui.pagination.previous')}
                disabled={page === 0 || list.isPlaceholderData}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
              >
                <ChevronLeft />
              </Button>
              <Button
                size="icon-sm"
                variant="outline"
                aria-label={t('ui.pagination.next')}
                disabled={page + 1 >= pageCount || list.isPlaceholderData}
                onClick={() => setPage((current) => current + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </PageContainer>
  )
}
