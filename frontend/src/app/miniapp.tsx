import { useEffect, useRef, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router-dom'
import { Loader2, TriangleAlert } from 'lucide-react'
import { requestFailureText, setUnauthorizedHandler } from '@/shared/api'
import { queryClient } from '@/shared/config'
import { i18next, isLanguage } from '@/shared/i18n'
import { telegramInitData, telegramWebApp } from '@/shared/lib/telegram-web-app'
import { ToastProvider, TooltipProvider } from '@/shared/ui'
import { ChatSurfaceContext } from '@/entities/chat'
import { ChatsPage } from '@/pages/chats'
import {
  MINIAPP_HOME,
  MiniAppHome,
  MiniAppKpd,
  MiniAppKpdDay,
  MiniAppSessionContext,
  MiniAppTask,
  MiniAppTasks,
  openMiniAppSession,
  parentPath,
  startPath,
  type MiniAppSession,
} from '@/pages/miniapp'
import { RealtimeBridge } from './providers/realtime-bridge'

type Phase =
  | { kind: 'opening' }
  | { kind: 'ready'; session: MiniAppSession }
  // `retry` — открыть сессию заново; без подписи Telegram повторять нечего.
  | { kind: 'failed'; message: string; retry: boolean }
  | { kind: 'expired' }

/**
 * Корень Telegram Mini App: КПД, задания и чаты в одном приложении.
 *
 * Личность подтверждает подпись Telegram: при открытии она обменивается на
 * куку сессии Mini App, и дальше экраны ходят теми же запросами, что и сайт.
 * Адрес не меняется (MemoryRouter): у WebView нет адресной строки, а «назад» —
 * кнопка Telegram. `?to=` из кнопки бота открывает сразу нужный экран.
 *
 * Шапки, меню и остальных разделов сайта здесь нет: всё, что сюда
 * импортировано, телефон качает до первого кадра.
 */
export function MiniApp() {
  // Страницу открыли не из Telegram (или кнопкой клавиатуры — такой запуск
  // подписи не получает): войти нечем.
  const [phase, setPhase] = useState<Phase>(() =>
    telegramInitData() === ''
      ? { kind: 'failed', message: i18next.t('miniapp.openFromBot'), retry: false }
      : { kind: 'opening' },
  )
  const [start] = useState(() => startPath(window.location.search))
  // Номер попытки открыть сессию: «Повторить» после обрыва связи увеличивает
  // его, и эффект ниже открывает сессию заново, не перезагружая приложение.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const webApp = telegramWebApp()
    webApp?.ready()
    webApp?.expand()
    webApp?.disableVerticalSwipes?.()

    const applyTheme = () => {
      document.documentElement.classList.toggle('dark', webApp?.colorScheme !== 'light')
    }
    applyTheme()
    webApp?.onEvent?.('themeChanged', applyTheme)
    return () => {
      webApp?.offEvent?.('themeChanged', applyTheme)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const initData = telegramInitData()
    if (initData === '') return
    openMiniAppSession(initData)
      .then(async (session) => {
        if (isLanguage(session.language)) await i18next.changeLanguage(session.language)
        if (!cancelled) setPhase({ kind: 'ready', session })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setPhase({
          kind: 'failed',
          message: requestFailureText(error, i18next.t),
          retry: true,
        })
      })
    // Кука живёт полдня, подпись Telegram — час: истёкшую сессию не продлить,
    // только открыть приложение заново.
    setUnauthorizedHandler(() => setPhase({ kind: 'expired' }))
    return () => {
      cancelled = true
      setUnauthorizedHandler(null)
    }
  }, [attempt])

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ToastProvider>
          {phase.kind === 'ready' ? (
            <MiniAppSessionContext.Provider value={phase.session}>
              <ChatSurfaceContext.Provider value="telegram">
                <MemoryRouter initialEntries={[start]}>
                  <RealtimeBridge />
                  <TelegramBackButton />
                  <Routes>
                    <Route path="/" element={<MiniAppHome />} />
                    <Route path="/kpd" element={<MiniAppKpd />} />
                    <Route path="/kpd/:day" element={<MiniAppKpdDay />} />
                    <Route path="/tasks" element={<MiniAppTasks />} />
                    <Route path="/tasks/:id" element={<MiniAppTask />} />
                    <Route path="/chats" element={<ChatsPage />} />
                    <Route path="/chats/:cabinet" element={<ChatsPage />} />
                    <Route path="/chats/observed/:observedRoomId" element={<ChatsPage />} />
                    {/* Ссылки на остальные страницы сайта (из тоста) здесь
                        некуда вести — на главный экран. */}
                    <Route path="*" element={<Navigate to={MINIAPP_HOME} replace />} />
                  </Routes>
                </MemoryRouter>
              </ChatSurfaceContext.Provider>
            </MiniAppSessionContext.Provider>
          ) : (
            <Status
              phase={phase}
              onRetry={() => {
                setPhase({ kind: 'opening' })
                setAttempt((count) => count + 1)
              }}
            />
          )}
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}

/**
 * Кнопка «Назад» Telegram. Пришёл на экран переходом — возвращает туда, откуда
 * пришёл. Экран открыт кнопкой бота, и истории нет — ведёт на уровень выше:
 * из задания к списку, из списка на главный.
 */
function TelegramBackButton() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()
  // Сколько переходов можно отмотать назад. MemoryRouter своей позиции в
  // истории не отдаёт, а `navigate(-1)` с первого экрана молча ничего не делает.
  const depth = useRef(0)

  useEffect(() => {
    if (navigationType === 'PUSH') depth.current += 1
    else if (navigationType === 'POP') depth.current = Math.max(0, depth.current - 1)
  }, [location.key, navigationType])

  const atHome = location.pathname === MINIAPP_HOME
  const { pathname } = location

  useEffect(() => {
    const button = telegramWebApp()?.BackButton
    if (!button) return
    if (atHome) {
      button.hide()
      return
    }
    const back = () => {
      if (depth.current > 0) navigate(-1)
      else navigate(parentPath(pathname), { replace: true })
    }
    button.onClick(back)
    button.show()
    return () => button.offClick(back)
  }, [atHome, pathname, navigate])

  return null
}

function Status({
  phase,
  onRetry,
}: {
  phase: Exclude<Phase, { kind: 'ready' }>
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (phase.kind === 'opening') {
    return (
      <div className="flex h-dvh items-center justify-center">
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  return (
    <div className="mx-auto flex h-dvh max-w-sm flex-col items-center justify-center gap-3 px-6 text-center">
      <TriangleAlert aria-hidden className="size-10 text-muted-foreground" strokeWidth={1.5} />
      <p className="text-sm">
        {phase.kind === 'expired' ? t('miniapp.expired') : phase.message}
      </p>
      {phase.kind === 'failed' && phase.retry ? (
        <button type="button" onClick={onRetry} className="text-sm font-medium text-primary">
          {t('common.retry')}
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => telegramWebApp()?.close()}
        className="text-sm font-medium text-primary"
      >
        {t('miniapp.close')}
      </button>
    </div>
  )
}
