import { useMemo } from 'react'
import { create } from 'zustand'

// Сервер шлёт «печатает» не чаще раза в 3 секунды; строка гаснет, если
// следующего сигнала нет дольше этого.
const TYPING_TTL_MS = 5000

interface TypingState {
  /** roomId → userId → имя. */
  byRoom: Record<number, Record<number, string>>
  start: (roomId: number, userId: number, name: string) => void
  stop: (roomId: number, userId: number) => void
}

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>()

export const useTypingStore = create<TypingState>((set, get) => ({
  byRoom: {},
  start: (roomId, userId, name) => {
    const key = `${roomId}/${userId}`
    clearTimeout(typingTimers.get(key))
    typingTimers.set(
      key,
      setTimeout(() => get().stop(roomId, userId), TYPING_TTL_MS),
    )
    set((state) => ({
      byRoom: {
        ...state.byRoom,
        [roomId]: { ...state.byRoom[roomId], [userId]: name },
      },
    }))
  },
  stop: (roomId, userId) => {
    const key = `${roomId}/${userId}`
    clearTimeout(typingTimers.get(key))
    typingTimers.delete(key)
    set((state) => {
      const room = state.byRoom[roomId]
      if (!room || !(userId in room)) return state
      const rest = { ...room }
      delete rest[userId]
      return { byRoom: { ...state.byRoom, [roomId]: rest } }
    })
  },
}))

const nobody: Record<number, string> = {}

/** Имена тех, кто печатает в треде, кроме меня. */
export function useTypists(roomId: number | null, selfId: number | undefined): string[] {
  const room = useTypingStore((state) =>
    roomId === null ? nobody : (state.byRoom[roomId] ?? nobody),
  )
  return useMemo(
    () =>
      Object.entries(room)
        .filter(([userId]) => Number(userId) !== selfId)
        .map(([, name]) => name),
    [room, selfId],
  )
}

interface PresenceState {
  online: Record<number, boolean>
  set: (userId: number, online: boolean) => void
  seed: (entries: { userId: number; online: boolean }[]) => void
}

/**
 * Кто в сети. Начальное состояние приходит со списком участников треда,
 * дальше его держат события сокета.
 */
export const usePresenceStore = create<PresenceState>((set) => ({
  online: {},
  set: (userId, online) =>
    set((state) => ({ online: { ...state.online, [userId]: online } })),
  seed: (entries) =>
    set((state) => {
      const next = { ...state.online }
      for (const entry of entries) next[entry.userId] = entry.online
      return { online: next }
    }),
}))
