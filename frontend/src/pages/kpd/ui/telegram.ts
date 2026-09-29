import { telegramInitData, telegramWebApp } from '@/shared/lib/telegram-web-app'

export { telegramWebApp }

export function initData(): string {
  return telegramInitData()
}

export function hapticSuccess(): void {
  // Необязательный эффект: на десктопе его может не быть, и это не повод падать.
  try {
    telegramWebApp()?.HapticFeedback?.notificationOccurred('success')
  } catch {
    /* пусто */
  }
}
