import { useCallback, useEffect, useState } from 'react'
import {
  AttendanceError,
  fetchState,
  sendCheckin,
  sendCheckout,
  type CheckoutResult,
  type ShiftView,
} from '../api/attendance-api'
import { ensureTelegramSdk, hapticSuccess, initData, telegramWebApp } from './telegram'
import { useCamera } from './use-camera'

const DRAFT_KEY = 'attendance:report-draft'
const MIN_REPORT = 30

type Screen = 'loading' | 'checkin' | 'open' | 'done' | 'error'

type Outcome =
  | { kind: 'checkin' }
  | { kind: 'open'; shift: ShiftView }
  | { kind: 'error'; message: string }

/**
 * Mini App учёта рабочего дня.
 *
 * Открывается из меню бота, поэтому личность подтверждает подпись Telegram, а не
 * cookie-сессия Control Like: сотрудник в веб-интерфейс не залогинен. Маршрут
 * `/checkin` живёт вне `RequireAuth` именно поэтому.
 *
 * Кадр берётся только из живого видеопотока. Файловых полей, drag-and-drop и вставки
 * из буфера здесь нет — это проверяется тестом по исходникам страницы.
 */
export function CheckinPage() {
  const [screen, setScreen] = useState<Screen>('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shift, setShift] = useState<ShiftView | null>(null)
  const [summary, setSummary] = useState<CheckoutResult['summary'] | null>(null)
  const [report, setReport] = useState('')
  const [busy, setBusy] = useState(false)

  const { videoRef, state: cameraState, start: startCamera, stop: stopCamera, grabFrame } =
    useCamera()

  const showError = useCallback((message: string) => {
    setError(message)
    setScreen('error')
  }, [])

  // Загрузка разделена на чистый запрос и применение результата: состояние меняется
  // только после await, иначе синхронный setState внутри эффекта даёт каскад
  // перерисовок (react-hooks/set-state-in-effect).
  const loadOutcome = useCallback(async (): Promise<Outcome> => {
    // SDK подключается первым: без него нет ни initData, ни ready()/expand().
    const sdkReady = await ensureTelegramSdk()
    if (!sdkReady) {
      return {
        kind: 'error',
        message:
          'Не удалось загрузить Telegram. Проверьте интернет и откройте приложение из бота заново.',
      }
    }

    const webApp = telegramWebApp()
    webApp?.ready()
    webApp?.expand()

    if (initData() === '') {
      return {
        kind: 'error',
        message: 'Откройте приложение кнопкой в боте — так Telegram подтверждает, кто вы.',
      }
    }
    try {
      const state = await fetchState(initData())
      return state.screen === 'open' && state.shift
        ? { kind: 'open', shift: state.shift }
        : { kind: 'checkin' }
    } catch (cause) {
      return {
        kind: 'error',
        message:
          cause instanceof AttendanceError
            ? cause.message
            : 'Нет связи с сервером. Проверьте интернет и попробуйте снова.',
      }
    }
  }, [])

  const applyOutcome = useCallback(
    (outcome: Outcome) => {
      if (outcome.kind === 'error') {
        showError(outcome.message)
        return
      }
      if (outcome.kind === 'open') {
        stopCamera()
        setShift(outcome.shift)
        setReport(sessionStorage.getItem(DRAFT_KEY) ?? '')
        setScreen('open')
        return
      }
      setScreen('checkin')
      void startCamera()
    },
    [showError, startCamera, stopCamera],
  )

  const reload = useCallback(async () => {
    setScreen('loading')
    applyOutcome(await loadOutcome())
  }, [applyOutcome, loadOutcome])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const outcome = await loadOutcome()
      if (!cancelled) applyOutcome(outcome)
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [applyOutcome, loadOutcome])

  const submitCheckin = async () => {
    setBusy(true)
    try {
      const frame = await grabFrame()
      if (!frame) {
        setNotice('Камера ещё не готова — подождите секунду.')
        return
      }
      const result = await sendCheckin(initData(), frame)

      hapticSuccess()
      stopCamera()
      setShift(result.shift)
      setNotice(result.message)
      setReport(sessionStorage.getItem(DRAFT_KEY) ?? '')
      setScreen('open')
    } catch (cause) {
      showError(
        cause instanceof AttendanceError
          ? cause.message
          : 'Не удалось отправить отметку. Проверьте связь и попробуйте снова.',
      )
    } finally {
      setBusy(false)
    }
  }

  const submitCheckout = async () => {
    if (report.trim().length < MIN_REPORT) return
    setBusy(true)
    try {
      const result = await sendCheckout(initData(), report.trim())

      sessionStorage.removeItem(DRAFT_KEY)
      hapticSuccess()
      setSummary(result.summary)
      setNotice(result.message)
      setScreen('done')
    } catch (cause) {
      showError(
        cause instanceof AttendanceError
          ? cause.message
          : 'Не удалось отправить отчёт. Черновик сохранён — попробуйте снова.',
      )
    } finally {
      setBusy(false)
    }
  }

  const onReportChange = (value: string) => {
    setReport(value)
    // Черновик переживает случайно закрытое приложение.
    sessionStorage.setItem(DRAFT_KEY, value)
  }

  const left = MIN_REPORT - report.trim().length

  return (
    <div className="flex min-h-screen flex-col bg-[var(--tg-theme-bg-color,var(--background))] text-[var(--tg-theme-text-color,var(--foreground))]">
      {screen === 'loading' && <p className="p-6 text-center opacity-70">Загружаю…</p>}

      {screen === 'checkin' && (
        <>
          <div className="relative flex-1 overflow-hidden bg-black">
            {/* playsInline обязателен для iOS: без него видео уходит в полный экран
                и своя разметка теряется. */}
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
            />
            <p className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent p-4 pb-10 text-white">
              {cameraState === 'ready'
                ? (notice || 'Посмотрите в камеру и отметьте приход')
                : 'Включаю камеру…'}
            </p>
          </div>
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => void submitCheckin()}
              disabled={busy || cameraState !== 'ready'}
              className="min-h-13 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] text-lg font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))] disabled:opacity-55"
            >
              {busy ? 'Отправляю…' : 'Отметить приход'}
            </button>
          </div>
        </>
      )}

      {(cameraState === 'denied' || cameraState === 'missing') && screen === 'checkin' && (
        <div className="p-5">
          <h1 className="mb-2 text-xl font-semibold">Нужен доступ к камере</h1>
          <p className="mb-3 opacity-70">
            {cameraState === 'missing'
              ? 'Камера не найдена или занята другим приложением.'
              : 'Приход отмечается живым кадром, поэтому без камеры отметка не работает. Готовый файл приложить нельзя.'}
          </p>
          <ol className="mb-4 list-decimal pl-5 opacity-70">
            <li>Откройте настройки Telegram → Разрешения → Камера.</li>
            <li>Разрешите Telegram доступ к камере.</li>
            <li>Вернитесь сюда и нажмите «Попробовать снова».</li>
          </ol>
          <button
            type="button"
            onClick={() => void startCamera()}
            className="min-h-12 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))]"
          >
            Попробовать снова
          </button>
        </div>
      )}

      {screen === 'open' && shift && (
        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <h1 className="mb-1 text-xl font-semibold">Завершить день</h1>
          <p className="mb-4 opacity-70">{notice || 'Отчёт увидит руководитель — пишите по делу.'}</p>

          <dl className="mb-4 rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-4">
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Приход</dt>
              <dd className="font-semibold">{shift.checkinTime}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="opacity-70">На смене</dt>
              <dd className="font-semibold">{shift.duration}</dd>
            </div>
          </dl>

          <textarea
            value={report}
            onChange={(event) => onReportChange(event.target.value)}
            placeholder="Что сделал сегодня, что осталось на завтра, что мешало"
            className="min-h-37 w-full rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-3"
          />
          <p className="mt-1 mb-4 text-sm opacity-70">
            {left > 0 ? `Ещё ${left} ${plural(left)}` : 'Можно отправлять'}
          </p>

          <button
            type="button"
            onClick={() => void submitCheckout()}
            disabled={busy || left > 0}
            className="min-h-13 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] text-lg font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))] disabled:opacity-55"
          >
            {busy ? 'Отправляю…' : 'Завершить день'}
          </button>
        </div>
      )}

      {screen === 'done' && summary && (
        <div className="p-5">
          <h1 className="mb-1 text-xl font-semibold">{notice}</h1>
          <p className="mb-4 opacity-70">Отчёт сохранён. Хорошего вечера.</p>
          <dl className="mb-4 rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-4">
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Приход</dt>
              <dd className="font-semibold">{summary.checkinTime}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Уход</dt>
              <dd className="font-semibold">{summary.checkoutTime}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Всего</dt>
              <dd className="font-semibold">{summary.duration}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => telegramWebApp()?.close()}
            className="min-h-12 w-full rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))]"
          >
            Закрыть
          </button>
        </div>
      )}

      {screen === 'error' && (
        <div className="p-5">
          <h1 className="mb-1 text-xl font-semibold">Не получилось</h1>
          <p className="mb-4 font-semibold text-[var(--tg-theme-destructive-text-color,var(--destructive))]">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void reload()}
            className="min-h-12 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))]"
          >
            Попробовать снова
          </button>
        </div>
      )}
    </div>
  )
}

function plural(count: number): string {
  const tail = Math.abs(count) % 100
  const last = tail % 10
  if (tail > 10 && tail < 20) return 'символов'
  if (last > 1 && last < 5) return 'символа'
  if (last === 1) return 'символ'
  return 'символов'
}
