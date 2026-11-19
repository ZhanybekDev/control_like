import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert, Video } from 'lucide-react'
import { cn, toDisplayDate } from '@/shared/lib'
import { ReportBody } from '@/shared/ui'
import {
  DaySlotLabel,
  useMyKpdDay,
  useMyKpdDays,
  type MyDaySlot,
} from '@/entities/kpd'
import { KpdDayForm } from '@/features/write-kpd'

/**
 * Свой КПД: слева свои дни месяца, справа своя смена и поле отчёта.
 *
 * Ни одного чужого имени и ни одного чужого счётчика: данные приходят с
 * маршрутов `/kpd/me/**`, которые идентификатор сотрудника не принимают
 * вовсе — аккаунт сервер берёт из куки.
 */
export function MyKpdTab({ month }: { month: string }) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<string | null>(null)

  const days = useMyKpdDays(month)

  const slots = useMemo(() => days.data?.days ?? [], [days.data])
  // Выбранный день действителен, пока он есть в текущем месяце. Иначе — самый
  // свежий: список отсортирован свежими вверх.
  const day =
    picked !== null && slots.some((slot) => slot.date === picked)
      ? picked
      : (slots[0]?.date ?? null)

  const detail = useMyKpdDay(day)
  const detailDay = detail.data ?? null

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
              {t('activity.vEtomMesyaceEsche2')}
            </p>
          )
        ) : detail.isPending ? (
          <Notice icon="spinner">{t('activity.loadingDay')}</Notice>
        ) : detail.isError ? (
          <Notice icon="alert">{t('activity.loadDayFailed')}</Notice>
        ) : detailDay === null ? (
          <Notice icon="spinner">{t('activity.loadingDay')}</Notice>
        ) : (
          // Форма показывается и для дня без КПД: писать можно за любой
          // прошедший день, и пустое поле — это приглашение, а не отказ.
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-medium">{toDisplayDate(day)}</span>
              {detailDay.editedByAdmin && (
                <span className="text-xs text-muted-foreground">
                  {t('activity.editedByAdmin')}
                </span>
              )}
            </div>
            {detailDay.mode === 'video' ? (
              // Судисполнитель текст не пишет: КПД сдаётся видео, а записанное
              // за день — сводка по видео или прежний текст — только для чтения.
              <>
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Video className="size-4" aria-hidden />
                  {t('activity.kpdByVideo')}
                </p>
                {detailDay.report !== null ? (
                  <ReportBody
                    report={detailDay.report}
                    format={detailDay.reportFormat}
                    className="text-sm break-words"
                  />
                ) : null}
              </>
            ) : (
              <KpdDayForm key={day} day={day} saved={detailDay} />
            )}
          </div>
        )}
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
      <DaySlotLabel slot={slot} />
    </button>
  )
}
