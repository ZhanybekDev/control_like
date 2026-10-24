import { createContext, useCallback, useContext } from 'react'
import { apiUrl } from '@/shared/api'
import { attachmentUrl, type AttachmentVariant } from '../api/chat-api'

export const ObservedAttachmentScope = createContext<number | null>(null)

export function useAttachmentUrl() {
  const roomId = useContext(ObservedAttachmentScope)
  return useCallback(
    (id: string, variant: AttachmentVariant, options: { download?: boolean } = {}) =>
      roomId === null
        ? attachmentUrl(id, variant, options)
        : apiUrl(
            `/chat/observed-rooms/${roomId}/attachments/${id}/${variant}${options.download ? '?download=1' : ''}`,
          ),
    [roomId],
  )
}
