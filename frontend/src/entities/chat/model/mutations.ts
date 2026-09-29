import { useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi } from '../api/chat-api'
import { markDeleted, upsertMessage } from './cache'
import { chatKeys } from './queries'
import type { ChatMessage, ForwardPayload, SendPayload, SendTaskPayload } from './types'

export function useSendMessage(peer: number) {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, SendPayload>({
    mutationFn: (payload) => chatApi.send(peer, payload),
    onSuccess: (message) => {
      upsertMessage(qc, peer, message)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}

export function useEditMessage(peer: number) {
  const qc = useQueryClient()
  return useMutation<ChatMessage, Error, { id: number; body: string }>({
    mutationFn: ({ id, body }) => chatApi.edit(id, body),
    onSuccess: (message) => upsertMessage(qc, peer, message),
  })
}

export function useDeleteMessage(peer: number) {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => chatApi.remove(id),
    onSuccess: (_, id) => {
      markDeleted(qc, peer, id)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}

export function useForwardMessage() {
  const qc = useQueryClient()
  return useMutation<{ forwarded: number }, Error, ForwardPayload>({
    mutationFn: (payload) => chatApi.forward(payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatKeys.rooms }),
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
  return useMutation<
    ChatMessage,
    Error,
    { peer: number; taskId: number; clientId: string }
  >({
    mutationFn: ({ peer, taskId, clientId }) =>
      chatApi.sendTaskCard(peer, { clientId, taskId }),
    onSuccess: (message, { peer }) => {
      upsertMessage(qc, peer, message)
      void qc.invalidateQueries({ queryKey: chatKeys.rooms })
    },
  })
}
