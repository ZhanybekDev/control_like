import { Suspense, lazy, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, TriangleAlert } from 'lucide-react'
import { Button } from '@/shared/ui'
import { cn, toDisplayDate } from '@/shared/lib'
import { useCheckout } from '@/entities/attendance'

// ProseMirror не должен приезжать тому, кто просто читает свои отчёты.
const RichTextEditor = lazy(() =>
  import('@/shared/ui/rich-text-editor').then((module) => ({
    default: module.RichTextEditor,
  })),
)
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

// Ключи перевода, а не подписи: таблица объявлена вне компонента, где `t()`
// ещё нет.
const STATE_TITLE_KEYS: Record<MyDayState, string> = {
  reported: 'activity.state.reported',
  no_report: 'activity.state.noReport',
  absent: 'activity.state.absent',
}

/**
 * Свой КПД: слева свои дни месяца, справа своя смена и поле отчёта.
 *
 * Ни одного чужого имени и ни одного чужого счётчика: данные приходят с
 * маршрутов `/attendance/me/**`, которые идентификатор сотрудника не принимают
 * вовсе — аккаунт сервер берёт из куки.
 */
export function MyKpdTab({ month }: { month: string }) {
  const { t } = useTranslation()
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
        {days.isPending && <Notice icon="spinner">{t('activity.loadingDays')}</Notice>}
        {days.isError && <Notice icon="alert">{t('activity.loadDaysFailed')}</Notice>}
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
            <Notice icon="spinner">{t('activity.loadingDays')}</Notice>
          ) : days.isError ? (
            <Notice icon="alert">{t('activity.loadDaysFailed')}</Notice>
          ) : (
            <p className="text-sm text-muted-foreground">
              В этом месяце ещё не было рабочих дней — выберите другой месяц в
              шапке.
            </p>
          )
        ) : detail.isPending ? (
          <Notice icon="spinner">{t('activity.loadingDay')}</Notice>
        ) : detail.isError ? (
          <Notice icon="alert">{t('activity.loadDayFailed')}</Notice>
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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // Старые отчёты — обычный текст. Открытый на правку, он становится документом
  // из одного абзаца: переносить всю базу ради этого незачем, а потерять текст
  // человека нельзя.
  const savedReport =
    shift.reportFormat === 'doc'
      ? (shift.report ?? '')
      : textToDoc(shift.report ?? '')
  const [draft, setDraft] = useState(savedReport)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['my-kpd'] })
  }

  const checkout = useCheckout()
  const save = useMutation({
    mutationFn: (text: string) => saveMyReport(day, text),
    onSuccess: invalidate,
  })

  const tooShort = docText(draft).length < MIN_REPORT_LENGTH
  const busy = save.isPending || checkout.isPending
  const failure = save.error ?? checkout.error
  const unchanged = docText(draft) === docText(savedReport)

  function submit(): void {
    if (tooShort || busy) return
    // Открытую смену закрывает checkout — он же проставляет реальное время
    // ухода. Отдельная запись отчёта закрыть день не может и не должна.
    if (shift.isOpen) {
      checkout.mutate(draft, { onSuccess: invalidate })
      return
    }
    save.mutate(draft)
  }

  return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-medium">{toDisplayDate(day)}</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                {shift.checkinTime} →{' '}
                {shift.isOpen ? t('activity.stillOnShift') : shift.checkoutTime}
                {shift.duration !== null && ` · ${shift.duration}`}
              </span>
              {shift.flags.length > 0 && (
                <span className="text-xs text-destructive">
                  {shift.flagsTitle}
                </span>
              )}
            </div>

            <Suspense
              fallback={
                <div className="min-h-64 animate-pulse rounded-md border bg-muted/40" />
              }
            >
              <RichTextEditor
                ariaLabel={t('activity.dayReport')}
                value={draft}
                onChange={setDraft}
              />
            </Suspense>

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
                {shift.isOpen ? t('workday.finishDay') : t('common.save')}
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
  const { t } = useTranslation()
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
        <span className="text-xs text-muted-foreground">
          {t('activity.weekendShort')}
        </span>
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
        {t(STATE_TITLE_KEYS[slot.state])}
      </span>
    </button>
  )
}

/** Старый текстовый отчёт как документ из абзацев — чтобы его можно было править. */
function textToDoc(text: string): string {
  if (text.trim() === '') return ''
  return JSON.stringify({
    type: 'doc',
    content: text.split(/\n+/).map((line) => ({
      type: 'paragraph',
      content: line === '' ? [] : [{ type: 'text', text: line }],
    })),
  })
}

/**
 * Текст внутри документа.
 *
 * Длину меряем по нему, а не по объёму разметки: пустой абзац весит десятки
 * символов и прошёл бы проверку минимальной длины, ничего не сказав читателю.
 * Это зеркало `reportDocText` на сервере — решает всё равно он.
 */
function docText(doc: string): string {
  if (doc === '') return ''
  try {
    const parsed: unknown = JSON.parse(doc)
    const parts: string[] = []
    const walk = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return
      const record = node as { text?: unknown; content?: unknown }
      if (typeof record.text === 'string') parts.push(record.text)
      if (Array.isArray(record.content)) record.content.forEach(walk)
    }
    walk(parsed)
    // Склейка без разделителей — счёт заведомо НЕ БОЛЬШЕ серверного: тот
    // добавляет перевод строки между блоками. Ошибаться здесь можно только в
    // эту сторону: кнопка загорится чуть позже, чем сервер готов принять, но
    // никогда не пообещает того, в чём он откажет. Через пробел было наоборот —
    // абзац из двух кусков с разным начертанием давал лишний символ.
    return parts.join('').trim()
  } catch {
    return doc.trim()
  }
}
