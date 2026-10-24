import { useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi } from '../api/chat-api'
import { markDeleted, upsertMessage } from './cache'
import { chatKeys } from './queries'
import { observedKeys } from './observed-queries'
import type { ChatMessage, ForwardPayload, SendPayload, SendTaskPayload } from './types'

export function useSendMessage(peer: number, observedRoomId?: number) {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, SendPayload>({
    onError: () => { if (observedRoomId !== undefined) void qc.invalidateQueries({ queryKey: observedKeys.all }) },
    mutationFn: (payload) =>
      observedRoomId === undefined
        ? chatApi.send(peer, payload)
        : chatApi.sendObserved(observedRoomId, payload),
    onSuccess: (message) => {
      if (observedRoomId !== undefined) {
        void qc.invalidateQueries({ queryKey: observedKeys.all })
        return
      }
      upsertMessage(qc, peer, message)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}

export function useEditMessage(peer: number, observedRoomId?: number) {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, { id: number; body: string }>({
    onError: () => { if (observedRoomId !== undefined) void qc.invalidateQueries({ queryKey: observedKeys.all }) },
    mutationFn: ({ id, body }) =>
      observedRoomId === undefined
        ? chatApi.edit(id, body)
        : chatApi.editObserved(observedRoomId, id, body),
    onSuccess: (message) =>
      observedRoomId === undefined
        ? upsertMessage(qc, peer, message)
        : void qc.invalidateQueries({ queryKey: observedKeys.all }),
  })
}

export function useDeleteMessage(peer: number, observedRoomId?: number) {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    onError: () => { if (observedRoomId !== undefined) void qc.invalidateQueries({ queryKey: observedKeys.all }) },
    mutationFn: (id) =>
      observedRoomId === undefined
        ? chatApi.remove(id)
        : chatApi.removeObserved(observedRoomId, id),
    onSuccess: (_, id) => {
      if (observedRoomId !== undefined) {
        void qc.invalidateQueries({ queryKey: observedKeys.all })
        return
      }
      markDeleted(qc, peer, id)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}

export function useForwardMessage(sourceRoomId?: number) {
  const qc = useQueryClient()
  return useMutation<{ forwarded: number }, Error, ForwardPayload>({
    onError: () => void qc.invalidateQueries({ queryKey: observedKeys.all }),
    mutationFn: (payload) =>
      sourceRoomId === undefined
        ? chatApi.forward(payload)
        : chatApi.forward(payload, sourceRoomId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
      void qc.invalidateQueries({ queryKey: observedKeys.all })
    },
  })
}

export function useMarkRead(peer: number) {
  const qc = useQueryClient()
  return useMutation<{ lastReadSeq: number }, Error, number>({
    mutationFn: (seq) => chatApi.markRead(peer, seq),
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatKeys.rooms }),
  })
}

/**
 * Задача в тред. Кабинет — в переменных, а не в хуке: диалог задачи выбирает
 * кабинет сам, и хук не должен пересоздаваться на каждый выбор.
 */
export function useSendTask() {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, { peer: number; payload: SendTaskPayload }>({
    mutationFn: ({ peer, payload }) => chatApi.sendTask(peer, payload),
    onSuccess: (message, { peer }) => {
      upsertMessage(qc, peer, message)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}

export function useSendTaskCard() {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, { peer: number; taskId: number; clientId: string }>({
    mutationFn: ({ peer, taskId, clientId }) => chatApi.sendTaskCard(peer, { clientId, taskId }),
    onSuccess: (message, { peer }) => {
      upsertMessage(qc, peer, message)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}
