import { useEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { Loader2, MessagesSquare } from 'lucide-react'
import { setUnauthorizedHandler } from '@/shared/api'
import { queryClient } from '@/shared/config'
import { i18next, isLanguage } from '@/shared/i18n'
import { telegramInitData, telegramWebApp } from '@/shared/lib/telegram-web-app'
import { ToastProvider, TooltipProvider } from '@/shared/ui'
import {
  CHAT_LIST_PATH,
  ChatSurfaceContext,
  chatApi,
  chatPath,
  useBackToChatList,
} from '@/entities/chat'
import { ChatsPage } from '@/pages/chats'
import { RealtimeBridge } from './providers/realtime-bridge'

type Phase =
  | { kind: 'opening' }
  | { kind: 'ready' }
  | { kind: 'failed'; message: string }
  | { kind: 'expired' }

/**
 * Корень Mini App чата в Telegram.
 *
 * Личность подтверждает подпись Telegram: при открытии она обменивается на
 * куку «только чат», и дальше приложение работает так же, как чат на сайте, —
 * те же треды, файлы, сокет. Адрес не меняется (MemoryRouter): у WebView нет
 * адресной строки, а «назад» — кнопка Telegram. `?peer=<номер>` из кнопки
 * уведомления открывает сразу нужный тред.
 */
export function ChatApp() {
  // Страницу открыли не из Telegram — подписи, которой можно войти, нет.
  const [phase, setPhase] = useState<Phase>(() =>
    telegramInitData() === ''
      ? { kind: 'failed', message: i18next.t('chat.telegram.openFromBot') }
      : { kind: 'opening' },
  )
  const peer = new URLSearchParams(window.location.search).get('peer')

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

    let cancelled = false
    const initData = telegramInitData()
    if (initData === '') {
      return () => {
        webApp?.offEvent?.('themeChanged', applyTheme)
      }
    }
    chatApi
      .openTelegramSession(initData)
      .then(async ({ language }) => {
        if (isLanguage(language)) await i18next.changeLanguage(language)
        if (!cancelled) setPhase({ kind: 'ready' })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setPhase({
          kind: 'failed',
          message: error instanceof Error ? error.message : String(error),
        })
      })
    // Кука живёт полдня, подпись Telegram — час: истёкшую сессию не продлить,
    // только открыть чат заново.
    setUnauthorizedHandler(() => setPhase({ kind: 'expired' }))
    return () => {
      cancelled = true
      webApp?.offEvent?.('themeChanged', applyTheme)
      setUnauthorizedHandler(null)
    }
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ToastProvider>
          {phase.kind === 'ready' ? (
            <ChatSurfaceContext.Provider value="telegram">
              <MemoryRouter initialEntries={[peer ? chatPath(peer) : CHAT_LIST_PATH]}>
                <RealtimeBridge />
                <TelegramBackButton />
                <Routes>
                  <Route path="/chats" element={<ChatsPage />} />
                  <Route path="/chats/:cabinet" element={<ChatsPage />} />
                  {/* Ссылки на страницы сайта (задача из тоста) здесь некуда вести. */}
                  <Route path="*" element={<Navigate to="/chats" replace />} />
                </Routes>
              </MemoryRouter>
            </ChatSurfaceContext.Provider>
          ) : (
            <Status phase={phase} />
          )}
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}

/** Кнопка «Назад» Telegram возвращает из треда к списку — как стрелка в треде. */
function TelegramBackButton() {
  const inThread = useLocation().pathname !== CHAT_LIST_PATH
  const back = useBackToChatList()

  useEffect(() => {
    const button = telegramWebApp()?.BackButton
    if (!button) return
    if (!inThread) {
      button.hide()
      return
    }
    button.onClick(back)
    button.show()
    return () => button.offClick(back)
  }, [inThread, back])

  return null
}

function Status({ phase }: { phase: Exclude<Phase, { kind: 'ready' }> }) {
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
      <MessagesSquare aria-hidden className="size-10 text-muted-foreground" strokeWidth={1.5} />
      <p className="text-sm">
        {phase.kind === 'expired' ? t('chat.telegram.expired') : phase.message}
      </p>
      <button
        type="button"
        onClick={() => telegramWebApp()?.close()}
        className="text-sm font-medium text-primary"
      >
        {t('chat.telegram.close')}
      </button>
    </div>
  )
}
