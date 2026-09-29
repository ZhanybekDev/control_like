import { useEffect } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { focusedRoomId, realtimeSocket, ServerEvent } from '@/shared/api'
import { isAttentive } from '@/shared/lib'
import { chatApi } from '../api/chat-api'
import {
  applyRead,
  applyReadToRooms,
  patchAttachment,
  peerOfRoom,
  showInRoomList,
  upsertMessage,
} from './cache'
import { usePresenceStore, useTypingStore } from './live-stores'
import { chatKeys, type HistoryData } from './queries'
import type {
  AttachmentEvent,
  MessageEvent,
  PresenceEvent,
  ReadEvent,
  TypingEvent,
} from './types'

// Столько тред успевает отметить пришедшее прочитанным (пауза отметки
// 250 мс плюс запрос), прежде чем список сверяется с сервером.
const ROOMS_SETTLE_MS = 1500

/**
 * Догон после обрыва связи: всё, что пришло в открытые треды, пока сокет
 * молчал. Без него сообщения за минуту без сети просто пропали бы с экрана.
 */
async function catchUp(qc: QueryClient): Promise<void> {
  const histories = qc.getQueriesData<HistoryData>({ queryKey: chatKeys.histories })
  for (const [key, data] of histories) {
    const peer = key[2]
    if (typeof peer !== 'number' || !data) continue
    let after = Math.max(
      0,
      ...data.pages.flatMap((page) => page.messages.map((message) => message.seq)),
    )
    for (;;) {
      const page = await chatApi.history(peer, { afterSeq: after })
      page.messages.forEach((message) => upsertMessage(qc, peer, message))
      if (!page.hasMore || page.messages.length === 0) break
      after = page.messages[page.messages.length - 1].seq
    }
    void qc.invalidateQueries({ queryKey: chatKeys.room(peer) })
  }
  void qc.invalidateQueries({ queryKey: chatKeys.rooms })
}

/**
 * События чата из сокета — в кэш запросов. Монтируется один раз на всё
 * приложение: новое сообщение должно попасть в историю треда и в список
 * тредов, даже если тред сейчас не открыт.
 */
export function useChatRealtime(): void {
  const qc = useQueryClient()

  useEffect(() => {
    const socket = realtimeSocket()
    let connectedBefore = false
    const typing = useTypingStore.getState()

    const apply = (event: MessageEvent): number | null => {
      const peer = peerOfRoom(qc, event.room)
      if (peer === null) return null
      upsertMessage(qc, peer, event.message)
      if (event.message.attachments.length > 0) {
        void qc.invalidateQueries({ queryKey: chatKeys.media(peer) })
      }
      // Новая карточка, смена статуса, удаление — вкладка «Задачи» сверяется.
      if (event.message.kind === 'task') {
        void qc.invalidateQueries({ queryKey: chatKeys.tasks(peer) })
      }
      return peer
    }
    const onNewMessage = (event: MessageEvent) => {
      const peer = apply(event)
      if (peer === null) return
      if (event.message.author) typing.stop(event.room.id, event.message.author.userId)
      if (focusedRoomId() === event.room.id && isAttentive()) {
        showInRoomList(qc, peer, event.message)
        // Сверка с сервером — когда тред успеет отметить прочтение. Если
        // сообщение не на экране (лента прокручена вверх), бейдж появится.
        setTimeout(() => void qc.invalidateQueries({ queryKey: chatKeys.rooms }), ROOMS_SETTLE_MS)
      } else {
        void qc.invalidateQueries({ queryKey: chatKeys.rooms })
      }
    }
    const onUpdatedMessage = (event: MessageEvent) => {
      if (apply(event) !== null) void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    }
    const onRead = (event: ReadEvent) => {
      const peer = peerOfRoom(qc, event.room)
      if (peer === null) return
      applyRead(qc, peer, event)
      if (applyReadToRooms(qc, peer, event) === 'mine') {
        void qc.invalidateQueries({ queryKey: chatKeys.rooms })
      }
    }
    const onTyping = (event: TypingEvent) =>
      typing.start(event.roomId, event.userId, event.name)
    const onAttachment = (event: AttachmentEvent) => {
      if (event.room === null || event.messageId === null) return
      const peer = peerOfRoom(qc, event.room)
      if (peer !== null) patchAttachment(qc, peer, event.messageId, event.attachment)
    }
    const onPresence = (event: PresenceEvent) =>
      usePresenceStore.getState().set(event.userId, event.online)
    const onCabinets = () => {
      void qc.invalidateQueries({ queryKey: ['cabinets'] })
      void qc.invalidateQueries({ queryKey: chatKeys.all })
    }
    // Пересадили в другой кабинет: всё, что знала вкладка о тредах, чужое.
    const onAccess = () => {
      qc.removeQueries({ queryKey: chatKeys.histories })
      void qc.invalidateQueries({ queryKey: chatKeys.all })
    }
    const onConnect = () => {
      if (connectedBefore) void catchUp(qc)
      connectedBefore = true
    }

    socket.on('connect', onConnect)
    socket.on(ServerEvent.MessageNew, onNewMessage)
    socket.on(ServerEvent.MessageUpdated, onUpdatedMessage)
    socket.on(ServerEvent.ReadUpdated, onRead)
    socket.on(ServerEvent.Typing, onTyping)
    socket.on(ServerEvent.AttachmentUpdated, onAttachment)
    socket.on(ServerEvent.Presence, onPresence)
    socket.on(ServerEvent.CabinetsChanged, onCabinets)
    socket.on(ServerEvent.AccessChanged, onAccess)
    return () => {
      socket.off('connect', onConnect)
      socket.off(ServerEvent.MessageNew, onNewMessage)
      socket.off(ServerEvent.MessageUpdated, onUpdatedMessage)
      socket.off(ServerEvent.ReadUpdated, onRead)
      socket.off(ServerEvent.Typing, onTyping)
      socket.off(ServerEvent.AttachmentUpdated, onAttachment)
      socket.off(ServerEvent.Presence, onPresence)
      socket.off(ServerEvent.CabinetsChanged, onCabinets)
      socket.off(ServerEvent.AccessChanged, onAccess)
    }
  }, [qc])
}
