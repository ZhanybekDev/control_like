import { useCallback, useEffect, useState } from 'react'
import {
  AttendanceError,
  fetchState,
  sendCheckin,
  sendCheckout,
  type CheckoutResult,
  type ShiftView,
} from '../api/attendance-api'
import { SwitchCamera } from 'lucide-react'
import { cn, useCamera } from '@/shared/lib'
import { ensureTelegramSdk, hapticSuccess, initData, telegramWebApp } from './telegram'

const DRAFT_KEY = 'attendance:report-draft'
const MIN_REPORT = 30

type Screen =
  | 'loading'
  | 'checkin'
  | 'open'
  | 'awaiting_report'
  | 'done'
  | 'error'

// Те же четыре состояния, что у сервера и у карточки на сайте. Три вместо
// четырёх означали бы, что Mini App показывает «Отметить приход» уже
// отмеченному дню, а оставить КПД после автозакрытия — негде.
type Outcome =
  | { kind: 'checkin' }
  | { kind: 'open'; shift: ShiftView }
  | { kind: 'awaiting_report'; shift: ShiftView }
  | { kind: 'done'; shift: ShiftView }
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
 *
 * Камера поднимается не при открытии страницы, а когда сервер ответил, что день
 * ещё не отмечен, и гаснет сразу после отметки: экраны КПД и «день закрыт» к
 * съёмке отношения не имеют.
 */
export function CheckinPage() {
  const [screen, setScreen] = useState<Screen>('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shift, setShift] = useState<ShiftView | null>(null)
  const [summary, setSummary] = useState<CheckoutResult['summary'] | null>(null)
  const [report, setReport] = useState('')
  const [busy, setBusy] = useState(false)

  const {
    videoRef,
    state: cameraState,
    facing,
    canSwitch,
    switchCamera,
    start,
    stop,
    grabFrame,
  } = useCamera()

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
      if (state.shift === null) return { kind: 'checkin' }
      switch (state.screen) {
        case 'open':
          return { kind: 'open', shift: state.shift }
        case 'awaiting_report':
          return { kind: 'awaiting_report', shift: state.shift }
        case 'done':
          return { kind: 'done', shift: state.shift }
        default:
          return { kind: 'checkin' }
      }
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
      // Камера нужна ровно на одном экране из четырёх. Поднимать её на
      // остальных значило бы просить разрешение у человека, который пришёл
      // оставить КПД, и держать индикатор съёмки горящим, пока он печатает.
      if (outcome.kind === 'open' || outcome.kind === 'awaiting_report') {
        stop()
        setShift(outcome.shift)
        setReport(sessionStorage.getItem(DRAFT_KEY) ?? '')
        setScreen(outcome.kind)
        return
      }
      if (outcome.kind === 'done') {
        stop()
        setShift(outcome.shift)
        setScreen('done')
        return
      }
      setScreen('checkin')
      void start()
    },
    [showError, start, stop],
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
      // Съёмка закончилась: дальше человек пишет КПД, и работающая камера на
      // этом экране — только горящий индикатор и расход батареи.
      stop()
      setShift(result.shift)
      setNotice(result.message)
      setReport(sessionStorage.getItem(DRAFT_KEY) ?? '')
      // Сервер сам решает, куда вести: повторная отметка за день оставляет на
      // экране «день отмечен», а не открывает смену.
      setScreen(result.screen === 'open' ? 'open' : 'done')
      // Сводки у отметки прихода нет — экран «день отмечен» строится из смены.
      setSummary(null)
    } catch (cause) {
      // Экран ошибки к съёмке отношения не имеет: держать камеру включённой,
      // пока человек читает, что отметка не дошла, незачем. Повторная попытка
      // поднимет её заново через reload → applyOutcome.
      stop()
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
      if (result.screen === 'checkin') {
        // Сервер сейчас так не отвечает — «нечего отчитывать» контроллер
        // отбивает ошибкой раньше. Но если ответит, экран отметки без камеры
        // будет тупиком: кнопка останется заблокированной навсегда.
        setScreen('checkin')
        void start()
      } else {
        setScreen('done')
      }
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
            {/* playsInline обязателен для iOS: без него видео уходит в полный
                экран и своя разметка теряется. Зеркалим только фронтальную —
                на тыловой перевернулся бы текст на доске или мониторе. */}
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={cn(
                'absolute inset-0 h-full w-full object-cover',
                facing === 'user' && '-scale-x-100',
              )}
            />
            <p className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent p-4 pb-10 text-white">
              {cameraState === 'ready'
                ? notice ||
                  (facing === 'user'
                    ? 'Посмотрите в камеру и отметьте приход'
                    : 'Наведите камеру на рабочее место')
                : 'Включаю камеру…'}
            </p>
            {canSwitch && cameraState === 'ready' ? (
              <button
                type="button"
                onClick={switchCamera}
                aria-label={
                  facing === 'user'
                    ? 'Переключить на тыловую камеру'
                    : 'Переключить на фронтальную камеру'
                }
                className="absolute right-4 bottom-4 flex size-12 items-center justify-center rounded-full bg-black/55 text-white"
              >
                <SwitchCamera className="size-6" />
              </button>
            ) : null}
          </div>
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => void submitCheckin()}
              disabled={busy || cameraState !== 'ready'}
              className="min-h-13 w-full rounded-xl bg-[var(--tg-theme-button-color,var(--primary))] text-lg font-semibold text-[var(--tg-theme-button-text-color,var(--primary-foreground))] disabled:opacity-55"
            >
              {busy ? 'Отправляю…' : 'Снять и отметить приход'}
            </button>
          </div>
        </>
      )}

      {(cameraState === 'denied' || cameraState === 'missing') &&
        screen === 'checkin' && (
          <div className="absolute inset-0 bg-[var(--tg-theme-bg-color,var(--background))] p-5">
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
              onClick={() => void start()}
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

      {/* Сводка есть только после завершения смены. У дописанного КПД и у
          повторной отметки её нет, поэтому экран строится из смены — иначе
          `screen === 'done' && summary` давал бы пустую страницу без выхода. */}
      {screen === 'done' && (shift || summary) && (
        <div className="p-5">
          <h1 className="mb-1 text-xl font-semibold">{notice}</h1>
          <p className="mb-4 opacity-70">
            {summary
              ? 'Отчёт сохранён. Хорошего вечера.'
              : 'Отметиться можно один раз в сутки — следующая отметка завтра.'}
          </p>
          <dl className="mb-4 rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-4">
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Приход</dt>
              <dd className="font-semibold">
                {summary?.checkinTime ?? shift?.checkinTime}
              </dd>
            </div>
            {summary ? (
              <div className="flex justify-between py-1">
                <dt className="opacity-70">Уход</dt>
                <dd className="font-semibold">{summary.checkoutTime}</dd>
              </div>
            ) : null}
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Всего</dt>
              <dd className="font-semibold">
                {summary?.duration ?? shift?.duration}
              </dd>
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

      {screen === 'awaiting_report' && shift && (
        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <h1 className="mb-1 text-xl font-semibold">Остался КПД</h1>
          <p className="mb-4 opacity-70">
            {notice ||
              'Смена закрылась автоматически. Опишите тот день — и всё.'}
          </p>

          <dl className="mb-4 rounded-xl bg-[var(--tg-theme-secondary-bg-color,var(--muted))] p-4">
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Приход</dt>
              <dd className="font-semibold">{shift.checkinTime}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="opacity-70">Всего</dt>
              <dd className="font-semibold">{shift.duration}</dd>
            </div>
          </dl>

          <textarea
            value={report}
            onChange={(event) => onReportChange(event.target.value)}
            placeholder="Что сделал в тот день"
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
            {busy ? 'Отправляю…' : 'Оставить КПД'}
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
