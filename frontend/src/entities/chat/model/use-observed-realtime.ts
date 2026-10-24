import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { realtimeSocket, ServerEvent } from '@/shared/api'
import {
  clearObservedAccess,
  observedAccessState,
  resumeObservedAccess,
  SESSION_CHANGE_CHANNEL,
} from '@/shared/config'
import { chatApi } from '../api/chat-api'
import { chatKeys } from './queries'
import { observedKeys } from './observed-queries'

export function useObservedRealtime(): void {
  const qc = useQueryClient()
  useEffect(() => {
    const socket = realtimeSocket()
    let disposed = false
    const disconnect = () => clearObservedAccess()
    const refresh = async () => {
      clearObservedAccess()
      const revision = observedAccessState().revision
      try {
        await qc.fetchQuery({
          queryKey: chatKeys.me,
          queryFn: ({ signal }) => chatApi.me(signal),
          staleTime: 0,
        })
        if (!disposed && socket.connected) resumeObservedAccess(revision)
      } catch {
        if (!disposed && revision === observedAccessState().revision) clearObservedAccess()
      }
    }
    const changed = ({ roomId }: { roomId: number }) => {
      const me = qc.getQueryData<{ userId: number }>(chatKeys.me)
      if (!me || !observedAccessState().ready) return
      void qc.resetQueries({ queryKey: observedKeys.rooms(me.userId) })
      void qc.invalidateQueries({ queryKey: observedKeys.room(me.userId, roomId) })
    }
    const sessionChanged = (event: MessageEvent | Event) => {
      clearObservedAccess()
      const complete =
        event instanceof CustomEvent
          ? event.detail === true
          : 'data' in event && event.data === 'changed'
      socket.disconnect()
      if (!complete) return
      void qc.invalidateQueries({ queryKey: ['session'] })
      void qc.invalidateQueries({ queryKey: chatKeys.me })
      socket.connect()
    }
    const restorePage = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      void qc.invalidateQueries({ queryKey: ['session'] })
      if (socket.connected) void refresh()
      else socket.connect()
    }
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SESSION_CHANGE_CHANNEL) : null
    channel?.addEventListener('message', sessionChanged)
    window.addEventListener(SESSION_CHANGE_CHANNEL, sessionChanged)
    window.addEventListener('pagehide', disconnect)
    window.addEventListener('pageshow', restorePage)
    socket.on('connect', refresh)
    socket.on('disconnect', disconnect)
    socket.on(ServerEvent.CabinetsChanged, refresh)
    socket.on(ServerEvent.AccessChanged, refresh)
    socket.on(ServerEvent.ObservedRoomChanged, changed)
    if (socket.connected) void refresh()
    return () => {
      disposed = true
      channel?.close()
      window.removeEventListener(SESSION_CHANGE_CHANNEL, sessionChanged)
      window.removeEventListener('pagehide', disconnect)
      window.removeEventListener('pageshow', restorePage)
      socket.off('connect', refresh)
      socket.off('disconnect', disconnect)
      socket.off(ServerEvent.CabinetsChanged, refresh)
      socket.off(ServerEvent.AccessChanged, refresh)
      socket.off(ServerEvent.ObservedRoomChanged, changed)
      clearObservedAccess()
      void qc.cancelQueries({ queryKey: chatKeys.me })
    }
  }, [qc])
}
