import { apiGet } from '@/shared/api'
import type { TelegramBot } from '../model/types'

export const telegramApi = {
  bot: (signal?: AbortSignal): Promise<TelegramBot> =>
    apiGet<TelegramBot>('/telegram/bot', { signal }),
}
