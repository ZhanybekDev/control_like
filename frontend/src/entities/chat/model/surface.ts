import { createContext, useContext } from 'react'

/**
 * Где открыт чат: на сайте (внутри оболочки с шапкой и меню) или в Mini App
 * Telegram, где кроме чата ничего нет — ни шапки, ни страниц задач.
 */
export type ChatSurface = 'site' | 'telegram'

export const ChatSurfaceContext = createContext<ChatSurface>('site')

export function useChatSurface(): ChatSurface {
  return useContext(ChatSurfaceContext)
}
