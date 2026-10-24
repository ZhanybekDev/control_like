import { useSyncExternalStore } from 'react'
import { queryClient } from './query-client'

let state = { revision: 0, ready: false, deniedRooms: new Set<number>() }
const listeners = new Set<() => void>()
export const observedAccessState = () => state
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useObservedAccessState() {
  return useSyncExternalStore(subscribe, observedAccessState, observedAccessState)
}

export function clearObservedAccess(): void {
  state = { revision: state.revision + 1, ready: false, deniedRooms: new Set<number>() }
  void queryClient.cancelQueries({ queryKey: ['chat-observed'] })
  queryClient.removeQueries({ queryKey: ['chat-observed'] })
  listeners.forEach((listener) => listener())
}

export function resumeObservedAccess(revision: number): void {
  if (revision !== state.revision) return
  state = { ...state, ready: true }
  listeners.forEach((listener) => listener())
}

export function denyObservedRoom(roomId: number): void {
  state = { ...state, deniedRooms: new Set([...state.deniedRooms, roomId]) }
  const filters = {
    predicate: (query: { queryKey: readonly unknown[] }) =>
      query.queryKey[0] === 'chat-observed' &&
      query.queryKey[3] === 'room' &&
      query.queryKey[4] === roomId,
  }
  void queryClient.cancelQueries(filters)
  queryClient.removeQueries(filters)
  listeners.forEach((listener) => listener())
}

export const SESSION_CHANGE_CHANNEL = 'ssi-session-change'
export function announceObservedSessionChange(complete = false): void {
  clearObservedAccess()
  window.dispatchEvent(new CustomEvent(SESSION_CHANGE_CHANNEL, { detail: complete }))
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(SESSION_CHANGE_CHANNEL)
    channel.postMessage(complete ? 'changed' : 'blocked')
    channel.close()
  }
}
