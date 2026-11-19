import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CircleCheck, Video } from 'lucide-react'
import { APP_TIME_ZONE, toDisplayDate } from '@/shared/lib'
import {
  confirmClosing,
  hapticSuccess,
  telegramWebApp,
} from '@/shared/lib/telegram-web-app'
import { useIntlLocale } from '@/shared/i18n'
import { requestFailureText } from '@/shared/api'
import { Button, ReportBody } from '@/shared/ui'
import { useMyKpdDay, useMyKpdToday, type MyDay } from '@/entities/kpd'
import { KpdDayForm } from '@/features/write-kpd'
import { KPD_TODAY, MINIAPP_HOME } from '../model/paths'
import { useMiniAppSession } from '../model/session'
import { Notice, Screen } from './screen'

const DAY_VALUE = /^\d{4}-\d{2}-\d{2}$/

// Черновик привязан к человеку и дню: вчерашний недописанный текст не должен
// всплыть в сегодняшнем КПД, а на телефоне с двумя аккаунтами Telegram WebView
// общий — чужой черновик не должен уйти как свой.
const DRAFT_KEY_PREFIX = 'kpd:draft:'

// Подтверждение надо успеть прочитать, поэтому приложение закрывается не сразу.
const CLOSE_AFTER_MS = 1500

// Сколько ждём закрытия, прежде чем перестать его обещать: старый клиент или
// страница, открытая в обычном браузере, `close()` не исполнят.
const CLOSE_GRACE_MS = 1500

/**
 * КПД за один день — сегодняшний (`/kpd/today`, кнопка «Написать КПД» в боте)
 * или любой прошедший из списка. Какой день «сегодня», решает сервер: часы
 * телефона могут быть в другом поясе.
 */
export function MiniAppKpdDay() {
  const { day = '' } = useParams<{ day: string }>()
  const isToday = day === KPD_TODAY
  const today = useMyKpdToday()
  const past = useMyKpdDay(!isToday && DAY_VALUE.test(day) ? day : null)

  // Несохранённый текст не должен теряться от свайпа; ушёл с экрана — вопрос
  // при закрытии больше не нужен.
  useEffect(() => () => confirmClosing(false), [])

  if (!isToday && !DAY_VALUE.test(day)) return <Navigate to="/kpd" replace />
  return <DayView query={isToday ? today : past} isToday={isToday} />
}

function DayView({
  query,
  isToday,
}: {
  query: ReturnType<typeof useMyKpdToday>
  isToday: boolean
}) {
  const { t } = useTranslation()
  const session = useMiniAppSession()
  // Момент, когда сервер подтвердил запись. Времени правки у записи в базе нет,
  // а человеку важно именно «когда я это отправил».
  const [savedAt, setSavedAt] = useState<Date | null>(null)

  if (query.isPending) {
    return (
      <Screen title={t('nav.activity')}>
        <Notice icon="spinner">{t('activity.loadingDay')}</Notice>
      </Screen>
    )
  }
  if (query.isError) {
    return (
      <Screen title={t('nav.activity')}>
        <Notice
          icon="alert"
          action={{ label: t('common.retry'), onClick: () => void query.refetch() }}
        >
          {requestFailureText(query.error, t)}
        </Notice>
      </Screen>
    )
  }

  const saved = query.data
  if (saved.mode === 'video') {
    return (
      <Screen title={isToday ? t('kpdCard.title') : toDisplayDate(saved.day)}>
        <VideoModeDay day={saved} isToday={isToday} />
      </Screen>
    )
  }
  if (savedAt !== null) {
    return (
      <SavedScreen
        day={saved.day}
        isToday={isToday}
        savedAt={savedAt}
        onAddMore={() => setSavedAt(null)}
      />
    )
  }

  return (
    <Screen title={isToday ? t('kpdCard.title') : toDisplayDate(saved.day)}>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {isToday ? toDisplayDate(saved.day) : t('kpdCard.dialogHint')}
          {saved.editedByAdmin ? ` · ${t('activity.editedByAdmin')}` : ''}
        </p>
        <KpdDayForm
          key={saved.day}
          day={saved.day}
          saved={saved}
          onSaved={() => {
            hapticSuccess()
            confirmClosing(false)
            setSavedAt(new Date())
          }}
          onDirtyChange={confirmClosing}
          draftKey={`${DRAFT_KEY_PREFIX}${session.userId}:${saved.day}`}
        />
      </div>
    </Screen>
  )
}

/**
 * День судисполнителя: текст ему закрыт — КПД сдаётся видеоотчётом на сайте
 * (запись с камеры в Mini App не делаем). Записанное за день — сводка по
 * видео или прежний текст — показывается только для чтения: форма здесь
 * означала бы текст, который сервер всё равно отвергнет.
 */
function VideoModeDay({ day, isToday }: { day: MyDay; isToday: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      {isToday ? <p className="text-sm text-muted-foreground">{toDisplayDate(day.day)}</p> : null}
      <p className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
        <Video className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        {t('miniapp.kpdByVideo')}
      </p>
      {day.report !== null ? (
        <ReportBody report={day.report} format={day.reportFormat} className="text-sm break-words" />
      ) : (
        <p className="text-sm text-muted-foreground">{t('miniapp.videoDayEmpty')}</p>
      )}
    </div>
  )
}

/**
 * Подтверждение на весь экран — выбор владельца (23.09): погасшая кнопка не
 * говорила, записан КПД или нет. Сегодняшний КПД пишут, придя из чата, и после
 * отправки делать здесь нечего — приложение закрывается само; за прошедший день
 * человек листает историю, и его возвращают к списку.
 */
function SavedScreen({
  day,
  isToday,
  savedAt,
  onAddMore,
}: {
  day: string
  isToday: boolean
  savedAt: Date
  onAddMore: () => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const navigate = useNavigate()
  const location = useLocation()
  const [closing, setClosing] = useState(isToday)

  useEffect(() => {
    if (!isToday) return
    const close = setTimeout(() => telegramWebApp()?.close(), CLOSE_AFTER_MS)
    // Приложение всё ещё открыто — обещание закрыться оказалось ложным, экран
    // перестаёт его повторять и отдаёт человеку ход.
    const giveUp = setTimeout(
      () => setClosing(false),
      CLOSE_AFTER_MS + CLOSE_GRACE_MS,
    )
    return () => {
      clearTimeout(close)
      clearTimeout(giveUp)
    }
  }, [isToday])

  // В прошедший день приходят из списка — туда и назад. Открыт первым экраном
  // (истории нет) — список встаёт на его место.
  const toDays = () => {
    if (location.key === 'default') navigate('/kpd', { replace: true })
    else navigate(-1)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 p-8 text-center">
      <CircleCheck aria-hidden className="size-16 text-emerald-500" strokeWidth={1.5} />
      <h1 className="text-2xl font-semibold">{t('miniapp.saved.title')}</h1>
      <p className="text-muted-foreground">
        {isToday
          ? t('miniapp.saved.atTime', {
              time: savedAt.toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: APP_TIME_ZONE,
              }),
            })
          : t('miniapp.saved.forDay', { date: toDisplayDate(day) })}
      </p>
      {closing ? (
        <p className="mt-2 text-sm text-muted-foreground">{t('miniapp.saved.closing')}</p>
      ) : (
        <div className="mt-2 flex w-full flex-col gap-2">
          {isToday ? (
            <p className="text-sm text-muted-foreground">{t('miniapp.saved.canClose')}</p>
          ) : null}
          <Button variant="outline" onClick={onAddMore}>
            {t('miniapp.saved.addMore')}
          </Button>
          {isToday ? (
            <Button variant="ghost" onClick={() => navigate(MINIAPP_HOME)}>
              {t('miniapp.saved.home')}
            </Button>
          ) : (
            <Button variant="ghost" onClick={toDays}>
              {t('miniapp.saved.toDays')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
