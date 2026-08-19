import { useQuery } from '@tanstack/react-query'
import { telegramApi } from '../api/telegram-api'
import type { TelegramBot } from './types'

export const telegramKeys = {
  bot: () => ['telegram', 'bot'] as const,
  personalLink: () => ['telegram', 'link'] as const,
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

/**
 * Персональная ссылка на бота: в ней токен, по которому бот сразу понимает,
 * кого привязывать, и ничего не переспрашивает.
 *
 * Токен живёт полчаса, поэтому ссылка не кэшируется навсегда, как имя бота.
 */
export function useMyTelegramLink(enabled = true) {
  return useQuery<TelegramBot>({
    queryKey: telegramKeys.personalLink(),
    queryFn: ({ signal }) => telegramApi.personalLink(signal),
    enabled,
    staleTime: 5 * 60 * 1000,
  })
}
