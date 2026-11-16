import { Cake, CalendarOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { cn } from '@/shared/lib'
import { AccountAvatar, type TimelineBirthday } from '@/entities/account'
import { useIntlLocale } from '@/shared/i18n'
import { dayLabel } from '../lib/date-label'

const TOMORROW = 1
const YESTERDAY = -1

// Подпись всегда есть — в отличие от панели месяца, где далёкие даты молчат:
// в ленте карточка без подписи выглядела бы недогруженной.
function relativeLabel(daysUntil: number, t: TFunction): string {
  if (daysUntil === 0) return t('birthdays.today')
  if (daysUntil === TOMORROW) return t('birthdays.tomorrow')
  if (daysUntil === YESTERDAY) return t('birthdays.yesterday')
  // Формы множественного числа считает i18next: у русского их четыре, у
  // кыргызского одна, и своя таблица здесь означала бы вторую реализацию правил.
  if (daysUntil > 0) return t('birthdays.inDays', { count: daysUntil })
  return t('birthdays.daysAgo', { count: Math.abs(daysUntil) })
}

// Шапка карточки: дата дня рождения. Отдельной строкой сверху, чтобы дату было
// видно, не читая карточку целиком.
function CardHeader({
  children,
  isToday,
}: {
  children: React.ReactNode
  isToday: boolean
}) {
  return (
    <span
      className={cn(
        'block border-b px-3 py-2 text-center text-sm font-semibold tabular-nums',
        isToday
          ? 'border-primary/40 bg-primary/15 text-primary'
          : 'border-border/70 bg-muted/40',
      )}
    >
      {children}
    </span>
  )
}

export function BirthdayCard({
  event,
  onSelect,
}: {
  event: TimelineBirthday
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const isPast = event.daysUntil < 0
  const isToday = event.daysUntil === 0
  const name = event.account.fullName ?? event.account.username

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        // `overflow-hidden` прижимает шапку и фото к скруглённым углам —
        // иначе их прямые углы торчат из рамки.
        'flex h-full w-full flex-col overflow-hidden rounded-2xl border text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        isToday
          ? 'border-primary/60 bg-primary/5 hover:bg-primary/10'
          : 'border-border/70 bg-card hover:bg-muted/60',
        // Прошедшие приглушены — лента читается слева направо как «было → будет».
        isPast && 'opacity-70',
      )}
    >
      <CardHeader isToday={isToday}>
        {dayLabel(event.date.day, event.date.month, locale)}
      </CardHeader>

      {/* Квадрат во всю ширину: фотографии сотрудников — главное в карточке,
          а не подпись к имени, поэтому это не аватарка-кружок. */}
      <AccountAvatar
        account={event.account}
        className="aspect-square w-full rounded-none text-4xl"
      />

      <span className="flex flex-1 flex-col gap-1 p-3 text-center">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span
          className={cn(
            'mt-auto flex items-center justify-center gap-1 pt-1 text-xs font-medium',
            isToday ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {isToday ? <Cake className="size-3.5" /> : null}
          {relativeLabel(event.daysUntil, t)}
        </span>
        <span className="block text-xs text-muted-foreground">
          {t(isPast ? 'birthdays.turnedAge' : 'birthdays.turningAge', {
            age: event.turningAge,
          })}
        </span>
      </span>
    </button>
  )
}

// Заглушка на месте сегодняшнего дня, когда праздновать некому. Стоит ровно на
// границе прошедших и предстоящих, поэтому лента открывается на ней и «сегодня»
// в ней читается, а не подразумевается пустотой между карточками.
export function NoBirthdayTodayCard({ today }: { today: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-dashed border-border/70">
      <CardHeader isToday={false}>{today}</CardHeader>
      <span className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
        <CalendarOff className="size-10 text-muted-foreground" />
        <span className="block space-y-1">
          <span className="block text-sm font-medium">{t('birthdays.today')}</span>
          <span className="block text-xs text-muted-foreground">
            {t('birthdays.niktoNePrazdnuetDen')}
          </span>
        </span>
      </span>
    </div>
  )
}
