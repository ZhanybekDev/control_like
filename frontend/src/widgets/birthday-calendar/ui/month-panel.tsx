import { Cake } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { formatDayMonth } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { AccountAvatar, type DirectoryEntry, type MonthBirthday } from '@/entities/account'

// Родительный падеж — для подписи вида «3 августа».

// Относительная подпись нужна только для сегодняшнего дня и ближайших дат.
// Для прошедших чисел месяца и далёких месяцев она молчит: «через 214 дней» —
// шум, а «−8 дней» — бессмыслица.
function relativeLabel(daysUntil: number, t: TFunction): string | null {
  if (daysUntil < 0) return null
  if (daysUntil === 0) return t('birthdays.today').toLocaleLowerCase()
  if (daysUntil === 1) return t('birthdays.tomorrow').toLocaleLowerCase()
  if (daysUntil > 31) return null
  // Формы множественного числа считает i18next — у языков их разное число.
  return t('birthdays.inDays', { count: daysUntil }).toLocaleLowerCase()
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
  const { t } = useTranslation()
  const locale = useIntlLocale()
  return (
    <aside className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Cake className="size-4" />{t('calendar.vEtomMesyace')}
      </h2>

      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('calendar.emptyMonth')}
        </p>
      ) : (
        <ul className="space-y-1">
          {events.map((event) => {
            const relative = relativeLabel(event.daysUntil, t)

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
                      {formatDayMonth(event.day, month, locale)} ·{' '}
                      {t('birthdays.turningAge', { age: event.turningAge })}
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
