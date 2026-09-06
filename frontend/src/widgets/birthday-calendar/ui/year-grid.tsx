import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { monthNames } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { Button } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { CalendarDate } from '@/entities/account'


const DAYS_IN_WEEK = 7

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function leadingBlanks(year: number, month: number): number {
  return (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % DAYS_IN_WEEK
}

// Мини-сетка месяца: только точки на днях с событиями, без аватаров — иначе
// вид «Год» потянул бы по сети фото всех сотрудников сразу.
function MiniMonth({
  year,
  month,
  count,
  daysWithEvents,
  isCurrent,
  onSelect,
}: {
  year: number
  month: number
  count: number
  daysWithEvents: Set<number>
  isCurrent: boolean
  onSelect: (month: number) => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const total = daysInMonth(year, month)
  const blanks = leadingBlanks(year, month)

  return (
    <button
      type="button"
      onClick={() => onSelect(month)}
      aria-label={t('calendar.monthCellLabel', {
        month: monthNames(locale)[month - 1],
        year,
        count,
      })}
      className={cn(
        'space-y-2 rounded-lg border p-3 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        isCurrent && 'ring-2 ring-primary',
        count === 0 && 'text-muted-foreground',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{monthNames(locale)[month - 1]}</span>
        <span
          className={cn(
            'text-xs tabular-nums',
            count === 0 ? 'text-muted-foreground' : 'font-medium text-primary',
          )}
        >
          {count}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {Array.from({ length: blanks }, (_, index) => (
          <span key={`blank-${index}`} className="size-1.5" />
        ))}
        {Array.from({ length: total }, (_, index) => index + 1).map((day) => (
          <span
            key={day}
            className={cn(
              'size-1.5 rounded-full',
              daysWithEvents.has(day) ? 'bg-primary' : 'bg-muted',
            )}
          />
        ))}
      </div>
    </button>
  )
}

export function YearGrid({
  year,
  today,
  counts,
  daysWithEvents,
  onPrevYear,
  onNextYear,
  onSelectMonth,
}: {
  year: number
  today: CalendarDate
  counts: number[]
  daysWithEvents: Set<number>[]
  onPrevYear: () => void
  onNextYear: () => void
  onSelectMonth: (month: number) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={onPrevYear}
          aria-label={t('ui.monthPicker.previousYear')}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-20 text-center text-lg font-medium tabular-nums">
          {year}
        </span>
        <Button
          variant="outline"
          size="icon"
          onClick={onNextYear}
          aria-label={t('ui.monthPicker.nextYear')}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {counts.map((count, index) => (
          <MiniMonth
            key={index}
            year={year}
            month={index + 1}
            count={count}
            daysWithEvents={daysWithEvents[index]}
            isCurrent={today.year === year && today.month === index + 1}
            onSelect={onSelectMonth}
          />
        ))}
      </div>
    </div>
  )
}
