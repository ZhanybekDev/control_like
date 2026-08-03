import { useQuery } from '@tanstack/react-query'
import { telegramApi } from '../api/telegram-api'
import type { TelegramBot } from './types'

export const telegramKeys = {
  bot: () => ['telegram', 'bot'] as const,
}

// Имя бота не меняется в течение сессии, поэтому не протухает и не
// перезапрашивается: одна загрузка на всё приложение.
export function useTelegramBot() {
  return useQuery<TelegramBot>({
    queryKey: telegramKeys.bot(),
    queryFn: ({ signal }) => telegramApi.bot(signal),
    staleTime: Infinity,
  })
}
