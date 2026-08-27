import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, TriangleAlert } from 'lucide-react'
import { Button, Textarea } from '@/shared/ui'
import { cn, toDisplayDate } from '@/shared/lib'
import { useCheckout } from '@/entities/attendance'
import {
  fetchMyDay,
  fetchMyDays,
  saveMyReport,
  type MyDay,
  type MyDaySlot,
  type MyDayState,
} from '../api/my-kpd-api'

// Зеркало MIN_REPORT_LENGTH на сервере: кнопка гаснет до запроса, но решает
// всё равно он — короткий КПД отклоняется тем же правилом и в Telegram.
const MIN_REPORT_LENGTH = 30

const STATE_TITLES: Record<MyDayState, string> = {
  reported: 'КПД сдан',
  no_report: 'нет КПД',
  absent: 'не отмечался',
}

/**
 * Свой КПД: слева свои дни месяца, справа своя смена и поле отчёта.
 *
 * Ни одного чужого имени и ни одного чужого счётчика: данные приходят с
 * маршрутов `/attendance/me/**`, которые идентификатор сотрудника не принимают
 * вовсе — аккаунт сервер берёт из куки.
 */
export function MyKpdTab({ month }: { month: string }) {
  const [picked, setPicked] = useState<string | null>(null)

  const days = useQuery({
    queryKey: ['my-kpd', 'days', month],
    queryFn: () => fetchMyDays(month),
  })

  const slots = useMemo(() => days.data?.days ?? [], [days.data])
  // Выбранный день действителен, пока он есть в текущем месяце. Иначе — самый
  // свежий: список отсортирован свежими вверх.
  const day =
    picked !== null && slots.some((slot) => slot.date === picked)
      ? picked
      : (slots[0]?.date ?? null)

  const detail = useQuery({
    queryKey: ['my-kpd', 'day', day],
    queryFn: () => fetchMyDay(day as string),
    enabled: day !== null,
  })

  const shift = detail.data?.shift ?? null

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <div className="rounded-lg border md:max-h-[70vh] md:overflow-y-auto">
        {days.isPending && <Notice icon="spinner">Загружаю дни…</Notice>}
        {days.isError && <Notice icon="alert">Не удалось загрузить дни.</Notice>}
        <ul>
          {slots.map((slot) => (
            <li key={slot.date}>
              <DayButton
                slot={slot}
                active={slot.date === day}
                onSelect={() => setPicked(slot.date)}
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border p-4 md:max-h-[70vh] md:overflow-y-auto">
        {day === null ? (
          days.isPending ? (
            <Notice icon="spinner">Загружаю дни…</Notice>
          ) : days.isError ? (
            <Notice icon="alert">Не удалось загрузить дни.</Notice>
          ) : (
            <p className="text-sm text-muted-foreground">
              В этом месяце ещё не было рабочих дней — выберите другой месяц в
              шапке.
            </p>
          )
        ) : detail.isPending ? (
          <Notice icon="spinner">Загружаю день…</Notice>
        ) : detail.isError ? (
          <Notice icon="alert">Не удалось загрузить день.</Notice>
        ) : shift === null ? (
          <p className="text-sm text-muted-foreground">
            За {toDisplayDate(day)} отметки нет. КПД привязан к смене: пока день
            не отмечен, писать отчёт не о чем.
          </p>
        ) : (
          // key={day} — черновик живёт внутри формы и рождается заново вместе с
          // днём. Синхронизировать его эффектом нельзя: setState в эффекте даёт
          // каскад перерисовок, а «сбросить при смене дня» — это ровно то, что
          // ключ и означает.
          <ReportForm key={day} day={day} shift={shift} />
        )}
      </div>
    </div>
  )
}

function ReportForm({
  day,
  shift,
}: {
  day: string
  shift: NonNullable<MyDay['shift']>
}) {
  const queryClient = useQueryClient()
  const savedReport = shift.report ?? ''
  const [draft, setDraft] = useState(savedReport)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['my-kpd'] })
  }

  const checkout = useCheckout()
  const save = useMutation({
    mutationFn: (text: string) => saveMyReport(day, text),
    onSuccess: invalidate,
  })

  const tooShort = draft.trim().length < MIN_REPORT_LENGTH
  const busy = save.isPending || checkout.isPending
  const failure = save.error ?? checkout.error
  const unchanged = draft.trim() === savedReport.trim()

  function submit(): void {
    if (tooShort || busy) return
    // Открытую смену закрывает checkout — он же проставляет реальное время
    // ухода. Отдельная запись отчёта закрыть день не может и не должна.
    if (shift.isOpen) {
      checkout.mutate(draft.trim(), { onSuccess: invalidate })
      return
    }
    save.mutate(draft.trim())
  }

  return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-medium">{toDisplayDate(day)}</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                {shift.checkinTime} →{' '}
                {shift.isOpen ? 'ещё на смене' : shift.checkoutTime}
                {shift.duration !== null && ` · ${shift.duration}`}
              </span>
              {shift.flags.length > 0 && (
                <span className="text-xs text-destructive">
                  {shift.flagsTitle}
                </span>
              )}
            </div>

            <Textarea
              aria-label="КПД за день"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Что сделал в этот день, что осталось, что мешало"
              className="min-h-64"
            />

            {failure && (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {failure.message}
              </p>
            )}

            <div className="flex items-center gap-3">
              <Button onClick={submit} disabled={tooShort || busy || unchanged}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                {/* Названия разные не для красоты: первое необратимо
                    заканчивает рабочий день, второе только правит текст. */}
                {shift.isOpen ? 'Завершить день' : 'Сохранить'}
              </Button>
              {tooShort ? (
                <span className="text-xs text-muted-foreground">
                  Опишите день хотя бы в {MIN_REPORT_LENGTH} символах.
                </span>
              ) : unchanged ? (
                <span className="text-xs text-muted-foreground">
                  Сохранено.
                </span>
              ) : null}
            </div>
          </div>
  )
}

function Notice({
  icon,
  children,
}: {
  icon: 'spinner' | 'alert'
  children: string
}) {
  return (
    <p
      className={cn(
        'flex items-center gap-2 p-4 text-sm',
        icon === 'alert' ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {icon === 'spinner' ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <TriangleAlert className="size-4" aria-hidden />
      )}
      {children}
    </p>
  )
}

function DayButton({
  slot,
  active,
  onSelect,
}: {
  slot: MyDaySlot
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'flex w-full items-baseline gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/60',
        active && 'bg-muted',
      )}
    >
      <span
        className={cn('font-medium', slot.isWeekend && 'text-muted-foreground')}
      >
        {toDisplayDate(slot.date)}
      </span>
      {slot.isWeekend && (
        <span className="text-xs text-muted-foreground">вых.</span>
      )}
      <span
        className={cn(
          'ml-auto text-xs',
          // Красным только «нет КПД» в будний день: в выходной и у «не
          // отмечался» это обычное дело, а не повод пугать.
          slot.state === 'no_report' && !slot.isWeekend
            ? 'text-destructive'
            : 'text-muted-foreground',
        )}
      >
        {STATE_TITLES[slot.state]}
      </span>
    </button>
  )
}
