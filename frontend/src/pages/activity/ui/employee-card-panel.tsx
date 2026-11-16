import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Loader2, Pencil, Trash2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  ReportBody,
} from '@/shared/ui'
import { proposalStatusLabel, type ProposalStatus } from '@/entities/proposal'
import { taskStatusLabel, type TaskStatus } from '@/entities/task'
import type { EmployeeCard, ReportRow } from '../api/activity-api'
import {
  deleteReport,
  editReport,
  type ReportEditPayload,
} from '../api/report-edit-api'
import { ReportEditForm } from './report-edit-form'

/**
 * Карточка сотрудника: его КПД, задачи и предложения за месяц.
 *
 * Модальное окно, а не блок под таблицей: содержимое длинное, и внизу страницы его
 * приходилось искать прокруткой, теряя из вида, чья это карточка.
 */
export function EmployeeCardPanel({
  open,
  query,
  onClose,
}: {
  open: boolean
  query: UseQueryResult<EmployeeCard>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<number | null>(null)
  const [confirming, setConfirming] = useState<number | null>(null)
  const [error, setError] = useState('')

  // Сводка пересчитывается после правки: она считает дни с КПД по тем же
  // записям, и оставить её со старыми числами значит показать неправду.
  const refresh = () => qc.invalidateQueries({ queryKey: ['activity'] })

  const save = useMutation<
    ReportRow,
    Error,
    { reportId: number; payload: ReportEditPayload }
  >({
    mutationFn: ({ reportId, payload }) => editReport(reportId, payload),
    onSuccess: async () => {
      setEditing(null)
      setError('')
      await refresh()
    },
    onError: (cause) => setError(cause.message),
  })

  const remove = useMutation<void, Error, number>({
    mutationFn: (reportId) => deleteReport(reportId),
    onSuccess: async () => {
      setConfirming(null)
      setError('')
      await refresh()
    },
    onError: (cause) => setError(cause.message),
  })

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Ограничение по высоте со своей прокруткой: месяц отчётов не должен
          растягивать окно за пределы экрана. */}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{query.data?.fullName ?? t('activity.summary.employee')}</DialogTitle>
          <DialogDescription>
            {query.data
              ? t('activity.employee.monthDays', {
                  month: query.data.month,
                  count: query.data.reports.length,
                })
              : t('activity.employee.subtitle')}
          </DialogDescription>
        </DialogHeader>

        {query.isPending && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t('common.uploading')}
          </p>
        )}

        {query.isError && (
          <p className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="size-4" aria-hidden />
            {t('activity.neUdalosZagruzitKartochku')}
          </p>
        )}

        {query.isSuccess && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              <h3 className="mb-2 font-medium">{t('activity.employee.reports')}</h3>
              {query.data.reports.length === 0 && (
                <p className="text-muted-foreground">
                  {t('activity.employee.noReports')}
                </p>
              )}
              <ul className="space-y-3">
                {query.data.reports.map((report) => (
                  <li key={report.id} className="rounded-md bg-muted/40 p-3">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium tabular-nums">{report.date}</p>
                        {report.editedByAdmin && (
                          <p className="text-xs text-muted-foreground">
                            {t('activity.editedByAdmin')}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-none items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('activity.employee.editReport')}
                          onClick={() => {
                            setEditing(editing === report.id ? null : report.id)
                            setConfirming(null)
                            setError('')
                          }}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('activity.employee.deleteReport')}
                          onClick={() => {
                            setConfirming(confirming === report.id ? null : report.id)
                            setEditing(null)
                            setError('')
                          }}
                        >
                          <Trash2 className="size-4 text-destructive" aria-hidden />
                        </Button>
                      </div>
                    </div>

                    <ReportBody
                      report={report.report}
                      format={report.reportFormat}
                      className="mt-2 text-sm"
                    />

                    {confirming === report.id && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
                        {/* Удаление снимает КПД за день целиком: день станет
                            пустым, и человек попадёт в «не написали». */}
                        <span>{t('activity.employee.deleteConfirm')}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(report.id)}
                        >
                          {remove.isPending
                            ? t('activity.employee.deleting')
                            : t('common.delete')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirming(null)}
                        >
                          {t('common.cancel')}
                        </Button>
                      </div>
                    )}

                    {editing === report.id && (
                      <ReportEditForm
                        report={report}
                        saving={save.isPending}
                        error={error}
                        onCancel={() => setEditing(null)}
                        onSubmit={(payload) =>
                          save.mutate({ reportId: report.id, payload })
                        }
                      />
                    )}

                    {error !== '' && confirming === report.id && (
                      <p className="mt-2 flex items-center gap-2 text-sm text-destructive">
                        <TriangleAlert className="size-4" aria-hidden />
                        {error}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="mb-2 font-medium">{t('activity.employee.tasks')}</h3>
                {query.data.tasks.length === 0 && (
                  <p className="text-muted-foreground">{t('activity.employee.noTasks')}</p>
                )}
                <ul className="space-y-2">
                  {query.data.tasks.map((task) => (
                    <li key={task.id} className="rounded-md bg-muted/40 p-2 text-sm">
                      <span className="font-medium">{task.title}</span>
                      <span className="text-muted-foreground">
                        {' '}
                        · {taskStatusLabel(task.status as TaskStatus, t)} · {task.createdAt}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="mb-2 font-medium">{t('activity.employee.proposals')}</h3>
                {query.data.proposals.length === 0 && (
                  <p className="text-muted-foreground">{t('activity.employee.noProposals')}</p>
                )}
                <ul className="space-y-2">
                  {query.data.proposals.map((proposal) => (
                    <li key={proposal.id} className="rounded-md bg-muted/40 p-2 text-sm">
                      <p className="whitespace-pre-wrap">{proposal.description}</p>
                      <p className="text-muted-foreground">
                        {proposalStatusLabel(proposal.status as ProposalStatus, t)} · {proposal.createdAt}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
