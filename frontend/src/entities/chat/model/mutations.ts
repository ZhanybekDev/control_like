import { useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi } from '../api/chat-api'
import { markDeleted, upsertMessage } from './cache'
import { chatKeys } from './queries'
import type { ChatMessage, SendPayload } from './types'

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
  return useMutation<
    { forwarded: number },
    Error,
    { id: number; peerCabinetIds: number[] }
  >({
    mutationFn: ({ id, peerCabinetIds }) => chatApi.forward(id, peerCabinetIds),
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
