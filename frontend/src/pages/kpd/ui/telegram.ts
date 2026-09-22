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

/**
 * SDK подключает `kpd.html` синхронным скриптом до приложения, поэтому к первому
 * рендеру он либо уже есть, либо не загрузился вовсе — тогда подписи нет, и
 * страница честно просит открыть её из бота.
 */
export function telegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null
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

