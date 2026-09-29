// Доступ к Telegram WebApp для Mini App. Типы объявлены здесь, а не пакетом:
// полей нужно несколько, а `any` в проекте запрещён.

interface TelegramHapticFeedback {
  notificationOccurred(type: 'error' | 'success' | 'warning'): void
}

interface TelegramBackButton {
  show(): void
  hide(): void
  onClick(callback: () => void): void
  offClick(callback: () => void): void
}

export interface TelegramWebApp {
  initData: string
  /** Тема Telegram у человека — Mini App рисуется в ней же. */
  colorScheme?: 'light' | 'dark'
  ready(): void
  expand(): void
  close(): void
  /** Bot API 7.7+: свайп вниз по ленте не должен закрывать приложение. */
  disableVerticalSwipes?(): void
  /** Bot API 6.2+: закрытие спрашивает подтверждения — пока есть что терять. */
  enableClosingConfirmation?(): void
  disableClosingConfirmation?(): void
  BackButton?: TelegramBackButton
  HapticFeedback?: TelegramHapticFeedback
  onEvent?(event: 'themeChanged', callback: () => void): void
  offEvent?(event: 'themeChanged', callback: () => void): void
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
  }
}

/**
 * SDK подключает html-страница Mini App синхронным скриптом до приложения,
 * поэтому к первому рендеру он либо уже есть, либо не загрузился вовсе —
 * тогда подписи нет, и страница честно просит открыть её из бота.
 */
export function telegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null
}

export function telegramInitData(): string {
  return telegramWebApp()?.initData ?? ''
}

/** Короткая вибрация «получилось» — там, где телефон её умеет. */
export function hapticSuccess(): void {
  telegramWebApp()?.HapticFeedback?.notificationOccurred('success')
}

/**
 * Спрашивать ли перед закрытием Mini App: набранный на телефоне абзац теряется
 * от одного свайпа, и восстановить его человеку неоткуда.
 */
export function confirmClosing(ask: boolean): void {
  const webApp = telegramWebApp()
  if (ask) webApp?.enableClosingConfirmation?.()
  else webApp?.disableClosingConfirmation?.()
}
