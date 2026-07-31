import { Cake } from 'lucide-react'
import { pluralDays } from '@/shared/lib'
import { AccountAvatar, type Account, type UpcomingBirthday } from '@/entities/account'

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

// «сегодня» и «завтра» — отдельные слова, а не «через 0 дней»: день рождения
// сегодня и есть тот случай, ради которого страницу открывают.
function relativeLabel(daysUntil: number): string {
  if (daysUntil === 0) return 'сегодня'
  if (daysUntil === 1) return 'завтра'
  return `через ${daysUntil} ${pluralDays(daysUntil)}`
}

function dateLabel(monthDay: string): string {
  const month = Number(monthDay.slice(0, 2))
  const day = Number(monthDay.slice(3))
  return `${day} ${MONTHS_GENITIVE[month - 1]}`
}

export function UpcomingPanel({
  events,
  onSelectAccount,
}: {
  events: UpcomingBirthday[]
  onSelectAccount: (account: Account) => void
}) {
  return (
    <aside className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Cake className="size-4" />
        Ближайшие
      </h2>

      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ближайших дней рождения нет.
        </p>
      ) : (
        <ul className="space-y-1">
          {events.map((event) => (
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
                    {dateLabel(event.monthDay)} · {relativeLabel(event.daysUntil)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    исполняется {event.turningAge}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
