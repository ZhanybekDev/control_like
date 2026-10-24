import { useSyncExternalStore } from 'react'
import { io, type Socket } from 'socket.io-client'

/**
 * Имена событий сокета — контракт с бэкендом
 * (`backend/src/realtime/realtime.events.ts` называет их так же буквально).
 */
export const ServerEvent = {
  MessageNew: 'message:new',
  MessageUpdated: 'message:updated',
  ReadUpdated: 'read:updated',
  Typing: 'typing',
  AttachmentUpdated: 'attachment:updated',
  Presence: 'presence',
  CabinetsChanged: 'cabinets:changed',
  AccessChanged: 'chat:access',
  ObservedRoomChanged: 'chat:observed-room',
  TaskUpdated: 'task:updated',
  NotificationNew: 'notification:new',
  NotificationRead: 'notification:read',
} as const

export const ClientEvent = {
  Typing: 'typing',
  Focus: 'focus',
  Visibility: 'visibility',
} as const

let socket: Socket | null = null

// Что вкладка сообщила о себе. Хранится здесь, чтобы повторить после
// переподключения: у нового сокета на сервере состояние чистое, и без повтора
// человек, смотрящий в тред, начал бы получать уведомления о нём.
const presence: { visible: boolean; roomId: number | null } = {
  visible: false,
  roomId: null,
}

/**
 * Единое соединение вкладки. Авторизуется кукой сессии — сайт и сокет на
 * одном origin (nginx на проде, прокси Vite в разработке), так же и Mini App.
 */
export function realtimeSocket(): Socket {
  if (!socket) {
    const created = io({
      path: '/socket.io',
      withCredentials: true,
      autoConnect: false,
    })
    created.on('connect', () => {
      created.emit(ClientEvent.Visibility, { visible: presence.visible })
      created.emit(ClientEvent.Focus, { roomId: presence.roomId })
    })
    socket = created
  }
  return socket
}

/** Вкладка на экране или спрятана — от этого зависит, тост или Web Push. */
export function reportVisibility(visible: boolean): void {
  presence.visible = visible
  if (socket?.connected) socket.emit(ClientEvent.Visibility, { visible })
}

/** Какой тред открыт — о нём этой вкладке уведомления не нужны. */
export function reportFocus(roomId: number | null): void {
  presence.roomId = roomId
  if (socket?.connected) socket.emit(ClientEvent.Focus, { roomId })
}

/** Тред, который человек сейчас читает; null — ни в какой не смотрит. */
export function focusedRoomId(): number | null {
  return presence.roomId
}

export function connectRealtime(): void {
  const current = realtimeSocket()
  if (!current.connected && !current.active) current.connect()
}

export function disconnectRealtime(): void {
  socket?.disconnect()
}

function subscribeConnection(listener: () => void): () => void {
  const current = realtimeSocket()
  current.on('connect', listener)
  current.on('disconnect', listener)
  return () => {
    current.off('connect', listener)
    current.off('disconnect', listener)
  }
}

/** Сокет на связи — иначе в шапке треда «Подключение…». */
export function useRealtimeConnected(): boolean {
  return useSyncExternalStore(
    subscribeConnection,
    () => realtimeSocket().connected,
    () => false,
  )
}
