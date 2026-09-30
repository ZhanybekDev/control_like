import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { MonthPicker, currentMonthValue } from '@/shared/ui'
import { DaySlotLabel, useMyKpdDays } from '@/entities/kpd'
import { Notice, Screen } from './screen'

const MONTH_VALUE = /^\d{4}-\d{2}$/

/**
 * Свои дни месяца — та же история, что «Мой КПД» на сайте: написан день или
 * нет, любой открывается и дописывается. Месяц — в адресе экрана, чтобы
 * «назад» из дня возвращал к тому же месяцу, а не к текущему.
 */
export function MiniAppKpd() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const asked = params.get('month')
  const month = asked !== null && MONTH_VALUE.test(asked) ? asked : currentMonthValue()
  const days = useMyKpdDays(month)
  const slots = days.data?.days ?? []

  return (
    <Screen
      title={t('nav.activity')}
      actions={
        <MonthPicker
          value={month}
          onChange={(value) => setParams({ month: value }, { replace: true })}
        />
      }
    >
      {days.isPending ? (
        <Notice icon="spinner">{t('activity.loadingDays')}</Notice>
      ) : days.isError ? (
        <Notice icon="alert">{t('activity.loadDaysFailed')}</Notice>
      ) : slots.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t('activity.vEtomMesyaceEsche2')}
        </p>
      ) : (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
          {slots.map((slot) => (
            <li key={slot.date}>
              <Link
                to={`/kpd/${slot.date}`}
                className="flex min-h-12 items-baseline gap-2 px-4 py-3 text-sm transition-colors active:bg-muted hover:bg-muted/60"
              >
                <DaySlotLabel slot={slot} />
                <ChevronRight
                  className="size-4 shrink-0 self-center text-muted-foreground"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  )
}
