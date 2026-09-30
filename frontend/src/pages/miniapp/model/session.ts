import { createContext, useContext } from 'react'

/** Кто открыл Mini App. Зеркало серверного `MiniAppSession`. */
export interface MiniAppSession {
  /** Логин — чьи задания «мои», чей комментарий можно удалить. */
  userId: number
  fullName: string
  language: string
}

export const MiniAppSessionContext = createContext<MiniAppSession | null>(null)

export function useMiniAppSession(): MiniAppSession {
  const session = useContext(MiniAppSessionContext)
  if (session === null) {
    throw new Error('useMiniAppSession вызван вне MiniAppSessionContext')
  }
  return session
}
