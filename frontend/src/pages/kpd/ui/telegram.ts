// Минимальный доступ к Telegram WebApp. Типы объявлены локально: подключать пакет
// ради четырёх полей незачем, а `any` в проекте запрещён.

interface TelegramHapticFeedback {
  notificationOccurred(type: 'error' | 'success' | 'warning'): void
}

interface TelegramWebApp {
  initData: string
  ready(): void
  expand(): void
  close(): void
  HapticFeedback?: TelegramHapticFeedback
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
  }
}

export function telegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null
}

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js'
const SDK_TIMEOUT_MS = 8000

/**
 * Подключить SDK Telegram.
 *
 * `window.Telegram.WebApp` не появляется сам — страницу обязан снабдить им этот скрипт.
 * Загружается он только здесь, а не в `index.html`, чтобы остальное приложение (админка,
 * задачи, заявки) не тянуло сторонний скрипт с telegram.org на каждой загрузке.
 *
 * Возвращает `false`, если SDK не поднялся: без него подтвердить личность нечем, и
 * честнее сказать об этом, чем показывать пустой экран.
 */
export function ensureTelegramSdk(): Promise<boolean> {
  if (telegramWebApp()) return Promise.resolve(true)

  return new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SDK_URL}"]`,
    )
    const script = existing ?? document.createElement('script')
    const finish = (ok: boolean) => resolve(ok && telegramWebApp() !== null)

    const timer = setTimeout(() => finish(false), SDK_TIMEOUT_MS)
    script.addEventListener('load', () => {
      clearTimeout(timer)
      finish(true)
    })
    script.addEventListener('error', () => {
      clearTimeout(timer)
      finish(false)
    })

    if (!existing) {
      script.src = SDK_URL
      script.async = true
      document.head.appendChild(script)
    }
  })
}

export function initData(): string {
  return telegramWebApp()?.initData ?? ''
}

export function hapticSuccess(): void {
  // Необязательный эффект: на десктопе его может не быть, и это не повод падать.
  try {
    telegramWebApp()?.HapticFeedback?.notificationOccurred('success')
  } catch {
    /* пусто */
  }
}

