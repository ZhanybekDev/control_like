import { ShiftPhoto } from './shift-photo'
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
import type { EmployeeCard, ShiftRow } from '../api/activity-api'
import { deleteShift, editShift, type ShiftEditPayload } from '../api/shift-edit-api'
import { ShiftEditForm } from './shift-edit-form'

/**
 * Карточка сотрудника: его смены с кадрами и отчётами, задачи и предложения за месяц.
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

  // Обе таблицы пересчитываются после правки: сводка на странице считает часы и КПД по
  // тем же сменам, и оставить её со старыми числами значит показать неправду.
  const refresh = () => qc.invalidateQueries({ queryKey: ['activity'] })

  const save = useMutation<ShiftRow, Error, { shiftId: number; payload: ShiftEditPayload }>({
    mutationFn: ({ shiftId, payload }) => editShift(shiftId, payload),
    onSuccess: async () => {
      setEditing(null)
      setError('')
      await refresh()
    },
    onError: (cause) => setError(cause.message),
  })

  const remove = useMutation<void, Error, number>({
    mutationFn: (shiftId) => deleteShift(shiftId),
    onSuccess: async () => {
      setConfirming(null)
      setError('')
      await refresh()
    },
    onError: (cause) => setError(cause.message),
  })

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Ограничение по высоте со своей прокруткой: месяц смен с кадрами не должен
          растягивать окно за пределы экрана. */}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{query.data?.fullName ?? 'Сотрудник'}</DialogTitle>
          <DialogDescription>
            {query.data
              ? `${query.data.month} · ${query.data.hours} ч по завершённым сменам`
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
              <h3 className="mb-2 font-medium">{t('activity.employee.shifts')}</h3>
              {query.data.shifts.length === 0 && (
                <p className="text-muted-foreground">{t('activity.employee.noShifts')}</p>
              )}
              <ul className="space-y-3">
                {query.data.shifts.map((shift) => (
                  <li key={shift.id} className="rounded-md bg-muted/40 p-3">
                    <div className="flex items-start gap-3">
                      <ShiftPhoto shiftId={shift.id} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{shift.date}</p>
                        <p className="text-sm text-muted-foreground">
                          {shift.isOpen
                            ? `с ${shift.checkinTime} — смена открыта`
                            : `${shift.checkinTime} → ${shift.checkoutTime} · ${shift.duration}`}
                        </p>
                        {shift.flags.length > 0 && (
                          <p className="mt-1 text-sm font-medium text-destructive">
                            {shift.flagsTitle}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-none items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('activity.employee.editShift')}
                          onClick={() => {
                            setEditing(editing === shift.id ? null : shift.id)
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
                          aria-label={t('activity.employee.deleteShift')}
                          onClick={() => {
                            setConfirming(confirming === shift.id ? null : shift.id)
                            setEditing(null)
                            setError('')
                          }}
                        >
                          <Trash2 className="size-4 text-destructive" aria-hidden />
                        </Button>
                      </div>
                    </div>

                    {shift.report === null ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        отчёта нет
                      </p>
                    ) : (
                      <ReportBody
                        report={shift.report}
                        format={shift.reportFormat}
                        className="mt-2 text-sm"
                      />
                    )}

                    {confirming === shift.id && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
                        {/* Кадр удаляется вместе со сменой — предупреждаем, потому что
                            восстановить его будет нечем. */}
                        <span>{t('activity.employee.deleteConfirm')}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(shift.id)}
                        >
                          {remove.isPending ? t('activity.employee.deleting') : t('common.delete')}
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

                    {editing === shift.id && (
                      <ShiftEditForm
                        shift={shift}
                        saving={save.isPending}
                        error={error}
                        onCancel={() => setEditing(null)}
                        onSubmit={(payload) => save.mutate({ shiftId: shift.id, payload })}
                      />
                    )}

                    {error !== '' && confirming === shift.id && (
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
                        · {task.status} · {task.createdAt}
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
                        {proposal.status} · {proposal.createdAt}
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
