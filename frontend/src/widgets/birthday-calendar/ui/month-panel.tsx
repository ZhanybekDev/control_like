import { Cake } from 'lucide-react'
import { pluralDays } from '@/shared/lib'
import { AccountAvatar, type DirectoryEntry, type MonthBirthday } from '@/entities/account'

// Родительный падеж — для подписи вида «3 августа».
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
] as const

// Относительная подпись нужна только для сегодняшнего дня и ближайших дат.
// Для прошедших чисел месяца и далёких месяцев она молчит: «через 214 дней» —
// шум, а «−8 дней» — бессмыслица.
function relativeLabel(daysUntil: number): string | null {
  if (daysUntil < 0) return null
  if (daysUntil === 0) return 'сегодня'
  if (daysUntil === 1) return 'завтра'
  if (daysUntil > 31) return null
  return `через ${daysUntil} ${pluralDays(daysUntil)}`
}

export function MonthPanel({
  month,
  events,
  onSelectAccount,
}: {
  month: number
  events: MonthBirthday[]
  onSelectAccount: (account: DirectoryEntry) => void
}) {
  return (
    <aside className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Cake className="size-4" />В этом месяце
      </h2>

      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          В этом месяце дней рождения нет.
        </p>
      ) : (
        <ul className="space-y-1">
          {events.map((event) => {
            const relative = relativeLabel(event.daysUntil)

            return (
              <li key={event.account.id}>
                <button
                  type="button"
                  onClick={() => onSelectAccount(event.account)}
                  className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <AccountAvatar
                    account={event.account}
                    className="size-9 shrink-0"
                  />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block truncate text-sm font-medium">
                      {event.account.fullName ?? event.account.username}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {event.day} {MONTHS_GENITIVE[month - 1]} · исполняется{' '}
                      {event.turningAge}
                    </span>
                    {relative === null ? null : (
                      <span className="block text-xs font-medium text-primary">
                        {relative}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
