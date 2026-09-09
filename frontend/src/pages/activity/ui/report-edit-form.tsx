import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { Button, Label, Textarea } from '@/shared/ui'
import type { ReportRow } from '../api/activity-api'
import type { ReportEditPayload } from '../api/report-edit-api'

/**
 * Правка чужого КПД администратором.
 *
 * Поле одно и простое: у записи не осталось ничего, кроме текста, — ни времени
 * прихода, ни ухода, ни флагов. Правится всегда текст без разметки, поэтому в
 * поле кладётся `reportPlain`: показать руководителю документ редактора значило
 * бы предложить ему редактировать JSON.
 */
export function ReportEditForm({
  report,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  report: ReportRow
  saving: boolean
  error: string
  onCancel: () => void
  onSubmit: (payload: ReportEditPayload) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(report.reportPlain)

  function submit(event: FormEvent): void {
    event.preventDefault()
    onSubmit({ report: text.trim() })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2">
      <Label htmlFor={`report-${report.id}`}>{t('activity.employee.reportText')}</Label>
      <Textarea
        id={`report-${report.id}`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="min-h-32"
      />
      {error !== '' && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || text.trim() === ''}>
          {saving ? t('common.saving') : t('common.save')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
