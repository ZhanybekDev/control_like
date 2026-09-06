import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { Button, DatePicker, Label, Textarea, TimePicker } from '@/shared/ui'
import { nowTimeValue, todayValue } from '@/shared/lib'
import type { ShiftRow } from '../api/activity-api'
import type { ShiftEditPayload } from '../api/shift-edit-api'

/**
 * Разбор и сборка полей даты и времени.
 *
 * Дата и время — раздельно и своими пикерами: нативные поля в каждом браузере свои, а
 * `type="month"` в Safari и вовсе рисуется без выбора.
 */
export interface DateTimeParts {
  date: string
  time: string
}

/** «17.08.2026» + «09:12» → ISO с локальным смещением браузера. */
export function toIso(parts: DateTimeParts): string | null {
  if (parts.date === '' || parts.time === '') return null
  const value = new Date(`${parts.date}T${parts.time}`)
  return Number.isNaN(value.getTime()) ? null : value.toISOString()
}

/** «17.08.2026» из карточки → 'ГГГГ-ММ-ДД' для DatePicker. */
export function partsFromRow(date: string, time: string | null): DateTimeParts {
  const [day, month, year] = date.split('.')
  return {
    date: year === undefined ? '' : `${year}-${month}-${day}`,
    time: time ?? '',
  }
}

export function ShiftEditForm({
  shift,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  shift: ShiftRow
  saving: boolean
  error: string
  onCancel: () => void
  onSubmit: (payload: ShiftEditPayload) => void
}) {
  const { t } = useTranslation()
  const [checkin, setCheckin] = useState(() => partsFromRow(shift.date, shift.checkinTime))
  const [checkout, setCheckout] = useState(() => partsFromRow(shift.date, shift.checkoutTime))
  // Текстовая проекция, а не сам отчёт: у форматированного в `report` лежит
  // документ, и администратор увидел бы JSON вместо текста сотрудника.
  const [report, setReport] = useState(shift.reportPlain ?? '')
  const [localError, setLocalError] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const checkinAt = toIso(checkin)
    if (checkinAt === null) {
      setLocalError(t('activity.shiftEdit.checkinRequired'))
      return
    }
    // Пустое время ухода — это «смена снова открыта», допустимый исход правки, если
    // ночной сценарий закрыл её ошибочно.
    const checkoutAt = checkout.time === '' ? null : toIso(checkout)
    if (checkout.time !== '' && checkoutAt === null) {
      setLocalError(t('activity.shiftEdit.badCheckout'))
      return
    }

    setLocalError('')
    onSubmit({
      checkinAt,
      checkoutAt,
      report: report.trim() === '' ? null : report.trim(),
    })
  }

  const shown = localError !== '' ? localError : error

  const setNow = () => setCheckout({ date: todayValue(), time: nowTimeValue() })

  return (
    <form onSubmit={submit} className="mt-3 space-y-4 border-t pt-3">
      {/* Один столбец на всю ширину: в двух колонках внутри узкого столбца карточки у
          поля даты обрезался год. */}
      <fieldset className="space-y-1">
        <Label htmlFor={`in-date-${shift.id}`}>{t('workday.checkin')}</Label>
        <div className="flex items-center gap-2">
          <DatePicker
            ariaLabel={t('activity.shiftEdit.checkinDate')}
            className="flex-1"
            value={checkin.date}
            onChange={(date) => setCheckin({ ...checkin, date })}
          />
          <TimePicker
            ariaLabel={t('activity.shiftEdit.checkinTime')}
            className="w-32"
            value={checkin.time}
            onChange={(time) => setCheckin({ ...checkin, time })}
          />
        </div>
      </fieldset>

      <fieldset className="space-y-1">
        <Label htmlFor={`out-date-${shift.id}`}>{t('workday.checkout')}</Label>
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker
            ariaLabel={t('activity.shiftEdit.checkoutDate')}
            className="flex-1"
            allowEmpty
            value={checkout.date}
            onChange={(date) => setCheckout({ ...checkout, date })}
          />
          <TimePicker
            ariaLabel={t('activity.shiftEdit.checkoutTime')}
            className="w-32"
            allowEmpty
            value={checkout.time}
            onChange={(time) => setCheckout({ ...checkout, time })}
          />
          {/* Чаще всего смену закрывают «сейчас» — руками это две подстановки. */}
          <Button type="button" variant="outline" size="sm" onClick={setNow}>
            {t('misc.seychas')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('activity.pustoeVremyaSmenaSnova')}
        </p>
      </fieldset>

      <fieldset className="space-y-1">
        <Label htmlFor={`report-${shift.id}`}>{t('activity.shiftEdit.report')}</Label>
        <Textarea
          id={`report-${shift.id}`}
          value={report}
          onChange={(event) => setReport(event.target.value)}
          placeholder={t('activity.shiftEdit.emptyReport')}
          rows={5}
        />
      </fieldset>

      {shown !== '' && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
          {shown}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? t('common.saving') : t('common.save')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <span className="text-xs text-muted-foreground">
          {t('activity.smenaBudetPomechenaKak')}
        </span>
      </div>
    </form>
  )
}


