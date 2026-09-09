import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchState, KpdError, sendReport, type MyDay } from '../api/kpd-api'
import {
  ensureTelegramSdk,
  hapticSuccess,
  initData,
  telegramWebApp,
} from './telegram'

const DRAFT_KEY = 'kpd:report-draft'
const MIN_REPORT = 30

/**
 * Mini App: КПД за сегодня.
 *
 * Открывается из меню бота, поэтому личность подтверждает подпись Telegram, а не
 * cookie-сессия Control Like: сотрудник в веб-интерфейс не залогинен. Маршрут
 * `/kpd` живёт вне `RequireAuth` именно поэтому.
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
    void ensureTelegramSdk()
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
              : messageOf(state.error, t('kpd.loadFailed'))}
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

  const save = useMutation({
    mutationFn: (text: string) => sendReport(signature, text),
    onSuccess: () => {
      hapticSuccess()
      forgetDraft()
      onSaved()
    },
  })

  const written = today.report !== null
  const left = Math.max(0, MIN_REPORT - report.trim().length)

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
      <p className="mt-1 mb-4 text-sm opacity-70">
        {left > 0 ? t('kpd.charsLeft', { count: left }) : t('kpd.canSend')}
      </p>

      {save.isError && (
        <p className="mb-3 text-sm text-[var(--tg-theme-destructive-text-color,var(--destructive))]">
          {messageOf(save.error, t('kpd.saveFailed'))}
        </p>
      )}

      <button
        type="button"
        onClick={() => save.mutate(report.trim())}
        disabled={
          save.isPending || left > 0 || report.trim() === (today.report ?? '')
        }
        className="min-h-13 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] text-lg font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))] disabled:opacity-55"
      >
        {save.isPending
          ? t('kpd.sending')
          : written
            ? t('kpd.update')
            : t('kpd.send')}
      </button>
    </div>
  )
}

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof KpdError ? cause.message : fallback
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
