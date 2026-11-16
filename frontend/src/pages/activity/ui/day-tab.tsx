import { useSubdivisionHierarchy } from '@/entities/config-option'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Loader2, TriangleAlert } from 'lucide-react'
import { cn, toDisplayDate } from '@/shared/lib'
import { fetchDayReport, fetchMonthDays, type DaySlot } from '../api/activity-api'
import { DayFeed } from './day-feed'

/**
 * КПД по дням: слева дни месяца, справа лента за выбранный.
 *
 * Месяц приходит из шапки страницы и общий с соседней вкладкой. Выбранный день здесь
 * не хранится напрямую: держать его в состоянии значило бы, что после смены месяца он
 * остаётся из прошлого — и лента показывает день, которого в списке уже нет. Вместо
 * этого хранится «что человек выбрал руками», а действующий день выводится из списка.
 */
export function DayTab({ month }: { month: string }) {
  const { t } = useTranslation()
  const hierarchy = useSubdivisionHierarchy()
  const [picked, setPicked] = useState<string | null>(null)

  const days = useQuery({
    queryKey: ['activity', 'days', month],
    queryFn: () => fetchMonthDays(month),
  })

  const slots = useMemo(() => days.data?.days ?? [], [days.data])
  // Выбранный день действителен, только пока он есть в текущем месяце. Иначе — самый
  // свежий доступный: список отсортирован свежими вверх, и это либо сегодня, либо
  // последний день прошедшего месяца.
  const day =
    picked !== null && slots.some((slot) => slot.date === picked)
      ? picked
      : (slots[0]?.date ?? null)

  const report = useQuery({
    queryKey: ['activity', 'day', day],
    queryFn: () => fetchDayReport(day as string),
    enabled: day !== null,
  })

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <div className="rounded-lg border md:max-h-[70vh] md:overflow-y-auto">
        {days.isPending && (
          <p className="flex items-center gap-2 p-4 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t('activity.loadingDays')}
          </p>
        )}
        {days.isError && (
          <p className="flex items-center gap-2 p-4 text-destructive">
            <TriangleAlert className="size-4" aria-hidden />
            {t('activity.loadDaysFailed')}
          </p>
        )}
        {days.isSuccess && slots.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            {t('activity.vEtomMesyaceEsche')}
          </p>
        )}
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

      <div className="rounded-lg border md:max-h-[70vh] md:overflow-y-auto">
        {/* Состояния у колонок общие, и рассказывают они о них одинаково.
            Отдельной ветки «день не выбран» здесь быть не может: день выводится
            из списка, и как только список непуст, первый день подставляется сам.
            Значит `day === null` означает ровно «дней нет» — грузятся, не
            загрузились или месяц пуст. */}
        {day === null ? (
          <EmptyFeed
            isPending={days.isPending}
            isError={days.isError}
          />
        ) : (
          <DayFeed
            subdivisions={hierarchy.data}
            report={report.data}
            isPending={report.isPending}
            isError={report.isError}
          />
        )}
      </div>
    </div>
  )
}

/** Правая колонка, когда дней нет: та же причина, что и слева, теми же словами. */
function EmptyFeed({
  isPending,
  isError,
}: {
  isPending: boolean
  isError: boolean
}) {
  const { t } = useTranslation()
  if (isPending) {
    return (
      <p className="flex items-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t('activity.loadingDays')}
      </p>
    )
  }
  if (isError) {
    return (
      <p className="flex items-center gap-2 p-4 text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        {t('activity.loadDaysFailed')}
      </p>
    )
  }
  return (
    <p className="p-4 text-sm text-muted-foreground">
      {t('activity.vEtomMesyaceEsche2')}
    </p>
  )
}

function DayButton({
  slot,
  active,
  onSelect,
}: {
  slot: DaySlot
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
      <span className={cn('font-medium', slot.isWeekend && 'text-muted-foreground')}>
        {toDisplayDate(slot.date)}
      </span>
      {/* Выходной помечается словом: иначе «не отметились сорок человек» в субботу
          читается как авария, а это просто выходной. */}
      {slot.isWeekend && (
        <span className="text-xs text-muted-foreground">{t('activity.weekendShort')}</span>
      )}
      <span className="ml-auto text-xs tabular-nums text-muted-foreground">
        {slot.reports > 0 && t('activity.dayReports', { value: slot.reports })}
        {slot.reports > 0 && slot.missing > 0 && ' · '}
        {slot.missing > 0 && (
          <span className={cn(!slot.isWeekend && 'text-destructive')}>
            {t('activity.dayMissing', { value: slot.missing })}
          </span>
        )}
      </span>
    </button>
  )
}
