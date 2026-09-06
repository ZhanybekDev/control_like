import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, RotateCcw, TriangleAlert } from 'lucide-react'
import { Button, Input, Label, TimePicker } from '@/shared/ui'
import { useConfigOptions } from '@/entities/config-option'
import {
  useDeleteShiftSchedule,
  useSaveShiftSchedule,
  useShiftSchedules,
  type ShiftSchedule,
} from '@/entities/shift-schedule'

interface FormState {
  workdayStart: string
  workdayEnd: string
  autoCloseHours: string
}

const EMPTY: FormState = {
  workdayStart: '09:00',
  workdayEnd: '18:30',
  autoCloseHours: '14',
}

function toForm(schedule: ShiftSchedule | undefined): FormState {
  if (!schedule) return EMPTY
  return {
    workdayStart: schedule.workdayStart,
    workdayEnd: schedule.workdayEnd,
    autoCloseHours: String(schedule.autoCloseHours),
  }
}


/**
 * Графики смен по подразделениям.
 *
 * Список подразделений берётся из справочника `subdivision` — того же, что заполняет
 * выпадающие списки в анкетах, — а не из уже сохранённых графиков: иначе новое
 * подразделение невозможно было бы настроить, пока у него нет строки.
 */
export function ShiftSchedulesEditor() {
  const { t } = useTranslation()
  const options = useConfigOptions()
  const schedules = useShiftSchedules()
  const save = useSaveShiftSchedule()
  const remove = useDeleteShiftSchedule()

  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [error, setError] = useState('')

  const subdivisions = (options.data ?? [])
    .filter((option) => option.category === 'subdivision')
    .map((option) => option.value)
  const byName = new Map((schedules.data ?? []).map((row) => [row.subdivision, row]))

  // Подразделения, у которых график есть, но в справочнике их уже нет (переименовали):
  // их нельзя прятать, иначе настройка останется действовать, а увидеть её будет негде.
  const orphaned = (schedules.data ?? [])
    .map((row) => row.subdivision)
    .filter((name) => !subdivisions.includes(name))
  const names = [...subdivisions, ...orphaned]

  const startEdit = (name: string) => {
    setEditing(name)
    setForm(toForm(byName.get(name)))
    setError('')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (editing === null) return
    setError('')

    save.mutate(
      {
        subdivision: editing,
        payload: {
          workdayStart: form.workdayStart,
          workdayEnd: form.workdayEnd,
          autoCloseHours: Number(form.autoCloseHours),
        },
      },
      {
        onSuccess: () => setEditing(null),
        onError: (cause) => setError(cause.message),
      },
    )
  }

  if (schedules.isPending || options.isPending) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t('common.uploading')}
      </p>
    )
  }

  if (schedules.isError) {
    return (
      <p className="flex items-center gap-2 text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        {t('configuration.neUdalosZagruzitGrafiki')}
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t('configuration.nachaloSmenyZadaetFlag')}
      </p>

      {names.length === 0 && (
        <p className="text-muted-foreground">
          {t('configuration.podrazdeleniyPokaNetDobavte')}
        </p>
      )}

      <ul className="space-y-2">
        {names.map((name) => {
          const schedule = byName.get(name)
          const isEditing = editing === name

          return (
            <li key={name} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{name}</span>
                {schedule ? (
                  <span className="text-sm text-muted-foreground">
                    {schedule.workdayStart}–{schedule.workdayEnd} · автозакрытие через{' '}
                    {schedule.autoCloseHours} ч
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">по умолчанию</span>
                )}

                <div className="ml-auto flex items-center gap-2">
                  {schedule && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => remove.mutate(name)}
                      title="Вернуть подразделение к общим значениям"
                    >
                      <RotateCcw className="size-4" aria-hidden />
                      {t('configuration.sbrosit')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={isEditing ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => (isEditing ? setEditing(null) : startEdit(name))}
                  >
                    {isEditing ? 'Отмена' : 'Настроить'}
                  </Button>
                </div>
              </div>

              {isEditing && (
                <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label>{t('configuration.nachaloSmeny')}</Label>
                    <TimePicker
                      ariaLabel={`Начало смены, ${name}`}
                      className="w-full"
                      value={form.workdayStart}
                      onChange={(workdayStart) => setForm({ ...form, workdayStart })}
                    />
                  </div>
                  <div>
                    <Label>{t('configuration.konecSmeny')}</Label>
                    <TimePicker
                      ariaLabel={`Конец смены, ${name}`}
                      className="w-full"
                      value={form.workdayEnd}
                      onChange={(workdayEnd) => setForm({ ...form, workdayEnd })}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`hours-${name}`}>{t('configuration.avtozakrytieCh')}</Label>
                    <Input
                      id={`hours-${name}`}
                      type="number"
                      min={1}
                      max={24}
                      value={form.autoCloseHours}
                      onChange={(event) =>
                        setForm({ ...form, autoCloseHours: event.target.value })
                      }
                      required
                    />
                  </div>

                  {error !== '' && (
                    <p className="sm:col-span-3 flex items-center gap-2 text-sm text-destructive">
                      <TriangleAlert className="size-4" aria-hidden />
                      {error}
                    </p>
                  )}

                  <div className="sm:col-span-3">
                    <Button type="submit" disabled={save.isPending}>
                      {save.isPending ? 'Сохраняю…' : 'Сохранить'}
                    </Button>
                  </div>
                </form>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
