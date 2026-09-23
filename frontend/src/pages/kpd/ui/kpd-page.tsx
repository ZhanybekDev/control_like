import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useIntlLocale } from '@/shared/i18n'
import {
  fetchState,
  KpdError,
  NO_ANSWER,
  sendReport,
  type MyDay,
} from '../api/kpd-api'
import { hapticSuccess, initData, telegramWebApp } from './telegram'

const DRAFT_KEY = 'kpd:report-draft'
const MIN_REPORT = 30

// Подтверждение надо успеть прочитать, поэтому приложение закрывается не сразу.
const CLOSE_AFTER_MS = 1500

// Сколько ждём закрытия, прежде чем перестать его обещать: старый клиент или
// страница, открытая в обычном браузере, `close()` не исполнят.
const CLOSE_GRACE_MS = 1500

/** Подстановки в текст перевода. */
type Translate = (key: string, options?: Record<string, unknown>) => string

/**
 * Mini App: КПД за сегодня.
 *
 * Открывается из меню бота, поэтому личность подтверждает подпись Telegram, а не
 * cookie-сессия Control Like: сотрудник в веб-интерфейс не залогинен. Поэтому
 * `/kpd` — не маршрут приложения под `RequireAuth`, а своя точка входа `kpd.html`.
 *
 * Поле здесь простое, без редактора разметки: набирать форматирование с
 * телефона неудобно, а серверу текст подходит так же, как документ из веба.
 */
export function KpdPage() {
  const { t } = useTranslation()
  // Подпись читается один раз: она не меняется, пока Mini App открыт, а
  // пересчитывать её на каждый рендер значило бы дёргать SDK впустую.
  const [signature] = useState(() => initData())

  // Запрос, а не эффект с useState: провайдер Query оборачивает и этот маршрут,
  // и состояния «загружаю / ошибка / данные» принадлежат ему.
  const state = useQuery({
    queryKey: ['kpd', 'miniapp', signature],
    queryFn: () => fetchState(signature),
    enabled: signature !== '',
    retry: false,
  })

  useEffect(() => {
    telegramWebApp()?.ready()
    telegramWebApp()?.expand()
  }, [])

  return (
    <div className="min-h-dvh bg-[var(--tg-theme-bg-color,var(--background))] text-[var(--tg-theme-text-color,var(--foreground))]">
      {signature === '' || state.isError ? (
        <div className="p-5">
          <h1 className="mb-2 text-xl font-semibold">{t('kpd.cannotOpen')}</h1>
          <p className="mb-4 opacity-70">
            {signature === ''
              ? t('kpd.openFromBot')
              : messageOf(state.error, t('kpd.loadFailed'), t)}
          </p>
          {signature !== '' && (
            <button
              type="button"
              onClick={() => void state.refetch()}
              className="min-h-12 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))]"
            >
              {t('kpd.retry')}
            </button>
          )}
        </div>
      ) : state.isPending ? (
        <div className="p-5 opacity-70">{t('kpd.loading')}</div>
      ) : (
        // key по дню: поле наполняется начальным значением при создании формы, а
        // не эффектом, синхронизирующим его с ответом сервера.
        <ReportForm
          key={state.data.today.day}
          employee={state.data.employee.fullName}
          today={state.data.today}
          signature={signature}
          onSaved={() => void state.refetch()}
        />
      )}
    </div>
  )
}

function ReportForm({
  employee,
  today,
  signature,
  onSaved,
}: {
  employee: string
  today: MyDay
  signature: string
  onSaved: () => void
}) {
  const { t } = useTranslation()
  // Уже написанный КПД показывается в поле: человек открывает приложение, чтобы
  // дополнить написанное, а не начать с чистого листа. Ничего не написано —
  // подставляется черновик прошлого захода.
  const [report, setReport] = useState(() => today.report ?? readDraft())

  // Момент, когда сервер подтвердил запись. Времени правки у записи в базе нет,
  // а человеку важно именно «когда я это отправил».
  const [savedAt, setSavedAt] = useState<Date | null>(null)

  const save = useMutation({
    mutationFn: (text: string) => sendReport(signature, text),
    onSuccess: () => {
      hapticSuccess()
      forgetDraft()
      setSavedAt(new Date())
      onSaved()
    },
  })

  if (savedAt !== null) {
    return (
      <SavedScreen savedAt={savedAt} onAddMore={() => setSavedAt(null)} />
    )
  }

  const written = today.report !== null
  const trimmed = report.trim()
  const left = Math.max(0, MIN_REPORT - trimmed.length)
  const unchanged = trimmed === (today.report ?? '')

  return (
    <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      <h1 className="mb-1 text-xl font-semibold">
        {written ? t('kpd.savedTitle') : t('kpd.title')}
      </h1>
      <p className="mb-4 opacity-70">
        {written ? t('kpd.savedHint') : t('kpd.hint', { name: employee })}
      </p>

      <textarea
        value={report}
        onChange={(event) => {
          setReport(event.target.value)
          rememberDraft(event.target.value)
        }}
        placeholder={t('kpd.placeholder')}
        className="min-h-45 w-full rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-3"
      />

      {/* Одна строка объясняет, чего кнопке не хватает: до этого неактивная
          кнопка просто гасла, и человек не знал, чего от него ждут. */}
      <p className="mt-1 mb-4 text-sm opacity-70">
        {left > 0
          ? t('kpd.charsLeft', { count: left })
          : unchanged
            ? t('kpd.nothingToSave')
            : t('kpd.canSend')}
      </p>

      {save.isError && (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-[var(--tg-theme-destructive-text-color,var(--destructive))] p-3 text-sm text-[var(--tg-theme-destructive-text-color,var(--destructive))]">
          <AlertIcon />
          <span>{messageOf(save.error, t('kpd.saveFailed'), t)}</span>
        </p>
      )}

      <button
        type="button"
        onClick={() => save.mutate(trimmed)}
        disabled={save.isPending || left > 0 || unchanged}
        className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] text-lg font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))] disabled:opacity-55"
      >
        {save.isPending ? (
          <>
            <Spinner />
            {t('kpd.sending')}
          </>
        ) : save.isError ? (
          t('kpd.tryAgain')
        ) : written ? (
          t('kpd.update')
        ) : (
          t('kpd.send')
        )}
      </button>
    </div>
  )
}

/**
 * Экран «сохранено».
 *
 * Занимает всё окно и закрывает приложение сам: человек пришёл из чата написать
 * КПД, и после отправки ему тут делать нечего. Раньше единственным признаком
 * успеха была погасшая кнопка — по ней нельзя отличить «записано» от «не
 * нажалось».
 */
function SavedScreen({
  savedAt,
  onAddMore,
}: {
  savedAt: Date
  onAddMore: () => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const [closing, setClosing] = useState(true)

  useEffect(() => {
    const close = setTimeout(() => telegramWebApp()?.close(), CLOSE_AFTER_MS)
    // Если приложение всё ещё открыто, обещание закрыться оказалось ложным —
    // страница перестаёт его повторять и отдаёт человеку ход.
    const giveUp = setTimeout(
      () => setClosing(false),
      CLOSE_AFTER_MS + CLOSE_GRACE_MS,
    )
    return () => {
      clearTimeout(close)
      clearTimeout(giveUp)
    }
  }, [])

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-8 text-center">
      <CheckIcon />
      <h1 className="text-2xl font-semibold">{t('kpd.savedNow')}</h1>
      <p className="opacity-70">
        {t('kpd.savedAtTime', {
          time: savedAt.toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit',
          }),
        })}
      </p>
      <p className="mt-2 text-sm opacity-60">
        {closing ? t('kpd.closingApp') : t('kpd.canCloseApp')}
      </p>
      {!closing && (
        <button
          type="button"
          onClick={onAddMore}
          className="mt-2 min-h-12 rounded-xl px-5 font-semibold text-[var(--tg-theme-link-color,var(--primary))]"
        >
          {t('kpd.addMore')}
        </button>
      )}
    </div>
  )
}

// Иконки нарисованы здесь, а не взяты из библиотеки: в бандл Mini App попадает
// только то, что нужно полю КПД, и тащить ради трёх фигур пакет незачем.

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-16 text-emerald-500"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m8 12.5 2.5 2.5L16 9.5" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5" />
      <path d="M12 17.5h.01" />
    </svg>
  )
}

function Spinner() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5 animate-spin"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  )
}

/**
 * Что показать человеку вместо ошибки.
 *
 * Отказ, объяснённый сервером, идёт как есть. Остальное — свои слова на языке
 * интерфейса: сервер отвечает по-русски, а приложение двуязычное.
 */
function messageOf(cause: unknown, fallback: string, t: Translate): string {
  if (!(cause instanceof KpdError)) return fallback
  if (cause.fromServer) return cause.message
  if (cause.status === NO_ANSWER) return t('kpd.noAnswer')
  if (cause.status === 401) return t('kpd.signatureExpired')
  if (cause.status >= 500) return t('kpd.serverSilent')
  return t('kpd.requestFailed', { status: cause.status })
}

/**
 * Черновик переживает случайное закрытие Mini App: набранный на телефоне абзац
 * теряется от одного свайпа, и восстановить его человеку неоткуда.
 *
 * Приватный режим и запрет на хранилище гасятся молча: черновик — удобство, а не
 * условие работы, и падать из-за него нельзя.
 */
function rememberDraft(value: string): void {
  try {
    localStorage.setItem(DRAFT_KEY, value)
  } catch {
    // См. комментарий выше.
  }
}

function forgetDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // См. комментарий выше.
  }
}

function readDraft(): string {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? ''
  } catch {
    return ''
  }
}
