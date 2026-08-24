import { Cake, CalendarOff } from 'lucide-react'
import { cn, pluralDays } from '@/shared/lib'
import { AccountAvatar, type TimelineBirthday } from '@/entities/account'

// Родительный падеж — «15 июня», а не «15 июнь». Именительные формы живут в
// shared/lib/months: это разные слова, и одной таблицей их не покрыть.
const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

const TOMORROW = 1
const YESTERDAY = -1

// Подпись всегда есть — в отличие от панели месяца, где далёкие даты молчат:
// в ленте карточка без подписи выглядела бы недогруженной.
function relativeLabel(daysUntil: number): string {
  if (daysUntil === 0) return 'Сегодня'
  if (daysUntil === TOMORROW) return 'Завтра'
  if (daysUntil === YESTERDAY) return 'Вчера'
  if (daysUntil > 0) return `Через ${daysUntil} ${pluralDays(daysUntil)}`

  const passed = Math.abs(daysUntil)
  return `${passed} ${pluralDays(passed)} назад`
}

export function BirthdayCard({
  event,
  onSelect,
}: {
  event: TimelineBirthday
  onSelect: () => void
}) {
  const isPast = event.daysUntil < 0
  const isToday = event.daysUntil === 0
  const name = event.account.fullName ?? event.account.username

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex h-full w-full flex-col items-center gap-3 rounded-2xl border p-5 text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        isToday
          ? 'border-primary/60 bg-primary/10 hover:bg-primary/15'
          : 'border-border/70 bg-card hover:bg-muted/60',
        // Прошедшие приглушены — лента читается слева направо как «было → будет».
        isPast && 'opacity-70',
      )}
    >
      <AccountAvatar
        account={event.account}
        className={cn(
          'size-16 shrink-0 text-lg',
          isToday && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      />

      <span className="block w-full space-y-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        {event.account.position === null ? null : (
          <span className="block truncate text-xs text-muted-foreground">
            {event.account.position}
          </span>
        )}
      </span>

      <span className="mt-auto block w-full space-y-1">
        <span className="block text-sm font-medium tabular-nums">
          {event.date.day} {MONTHS_GENITIVE[event.date.month - 1]}
        </span>
        <span
          className={cn(
            'flex items-center justify-center gap-1 text-xs font-medium',
            isToday ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {isToday ? <Cake className="size-3.5" /> : null}
          {relativeLabel(event.daysUntil)}
        </span>
        <span className="block text-xs text-muted-foreground">
          {isPast ? 'исполнилось' : 'исполняется'} {event.turningAge}
        </span>
      </span>
    </button>
  )
}

// Заглушка на месте сегодняшнего дня, когда праздновать некому. Стоит ровно на
// границе прошедших и предстоящих, поэтому лента открывается на ней и «сегодня»
// в ней читается, а не подразумевается пустотой между карточками.
export function NoBirthdayTodayCard() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border/70 p-5 text-center">
      <CalendarOff className="size-8 text-muted-foreground" />
      <span className="block space-y-1">
        <span className="block text-sm font-medium">Сегодня</span>
        <span className="block text-xs text-muted-foreground">
          Никто не празднует день рождения
        </span>
      </span>
    </div>
  )
}
