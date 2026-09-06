import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { monthNames, weekdayNamesShort } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { Button } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { DirectoryEntry, BirthdayEvent, CalendarDate } from '@/entities/account'

// Неделя начинается с понедельника — русская календарная норма.


const DAYS_IN_WEEK = 7

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function daysInMonth(year: number, month: number): number {
  // Нулевой день следующего месяца — последний день текущего.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

// Сколько пустых ячеек перед первым числом. getUTCDay() отдаёт 0 для воскресенья,
// поэтому сдвигаем на понедельник-первый.
function leadingBlanks(year: number, month: number): number {
  return (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % DAYS_IN_WEEK
}

// В чипе помещается только фамилия; у аккаунтов без ФИО показываем логин, а
// если он ещё и скрыт от коллег — честный прочерк вместо пустоты.
function shortName(account: DirectoryEntry): string {
  if (account.fullName === null) return account.username ?? '—'
  return account.fullName.split(' ')[0]
}

// Без аватара: в ячейке шириной с колонку он съедал место под имя, и фамилия
// обрезалась до «Мавла…». Заодно это снимает по одной авторизованной загрузке
// фото на каждого человека в месяце — в панели справа аватары остались.
function DayChip({
  event,
  onSelect,
}: {
  event: BirthdayEvent
  onSelect: (account: DirectoryEntry) => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={() => onSelect(event.account)}
      title={t('calendar.turningAgeTitle', {
        name: event.account.fullName ?? event.account.username,
        age: event.turningAge,
      })}
      className="block w-full truncate rounded-md px-1 py-0.5 text-left text-xs transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {shortName(event.account)}
    </button>
  )
}

export function MonthGrid({
  year,
  month,
  today,
  eventsByDay,
  onPrev,
  onNext,
  onToday,
  onSelectAccount,
}: {
  year: number
  month: number
  today: CalendarDate
  eventsByDay: Map<string, BirthdayEvent[]>
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onSelectAccount: (account: DirectoryEntry) => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const total = daysInMonth(year, month)
  const blanks = leadingBlanks(year, month)
  const days = Array.from({ length: total }, (_, index) => index + 1)
  const monthHasEvents = days.some((day) =>
    eventsByDay.has(`${pad2(month)}-${pad2(day)}`),
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={onPrev}
          aria-label={t('ui.datePicker.previousMonth')}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-44 text-center text-lg font-medium">
          {monthNames(locale)[month - 1]} {year}
        </span>
        <Button
          variant="outline"
          size="icon"
          onClick={onNext}
          aria-label={t('ui.datePicker.nextMonth')}
        >
          <ChevronRight className="size-4" />
        </Button>
        <Button variant="ghost" onClick={onToday} className="ml-2">
          {t('birthdays.today')}
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
        {weekdayNamesShort(locale).map((weekday) => (
          <div
            key={weekday}
            className="bg-muted px-2 py-1.5 text-center text-xs font-medium text-muted-foreground"
          >
            {weekday}
          </div>
        ))}

        {Array.from({ length: blanks }, (_, index) => (
          <div
            key={`blank-${index}`}
            data-day-cell=""
            className="min-h-16 bg-background sm:min-h-24"
          />
        ))}

        {days.map((day) => {
          const events = eventsByDay.get(`${pad2(month)}-${pad2(day)}`)
          const hasEvents = events !== undefined
          const isToday =
            today.year === year && today.month === month && today.day === day

          return (
            <div
              key={day}
              data-day-cell=""
              data-event-day={hasEvents ? 'true' : undefined}
              className={cn(
                'min-h-16 space-y-1 p-1.5 sm:min-h-24',
                // Слабая заливка связывает число с чипами под ним в один блок;
                // сильный акцент несёт само число, иначе месяц с пятью
                // событиями превращается в набор кричащих плашек.
                hasEvents ? 'bg-primary/5' : 'bg-background',
                isToday && 'ring-2 ring-inset ring-primary',
              )}
            >
              {/* Число в круге — как отмеченная дата в настенном календаре.
                  Обводка ячейки означает «сегодня», заливка числа — «есть
                  событие»; вместе они читаются и не спорят друг с другом. */}
              <div
                className={cn(
                  'flex size-6 items-center justify-center rounded-full text-xs',
                  hasEvents && 'bg-primary font-semibold text-primary-foreground',
                  !hasEvents && isToday && 'font-semibold text-primary',
                  !hasEvents && !isToday && 'text-muted-foreground',
                )}
              >
                {day}
              </div>
              {/* На узком экране в ячейку не влезает даже фамилия — там роль
                  сетки сводится к «в какие дни», а имена берутся из панели
                  ниже, которая на мобильном встаёт под календарём. */}
              <div className="hidden sm:block sm:space-y-1">
                {events?.map((event) => (
                  <DayChip
                    key={event.account.id}
                    event={event}
                    onSelect={onSelectAccount}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {monthHasEvents ? null : (
        <p className="text-sm text-muted-foreground">
          {t('calendar.emptyMonth')}
        </p>
      )}
    </div>
  )
}
