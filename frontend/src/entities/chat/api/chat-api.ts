import { apiDelete, apiGet, apiPatch, apiPost, apiUrl } from '@/shared/api'
import type {
  AttachmentView,
  ChatMe,
  ChatMessage,
  HistoryPage,
  MediaPage,
  MediaSection,
  ReaderView,
  RoomDetail,
  RoomMembers,
  RoomSummary,
  SendPayload,
  UploadAs,
  UploadTicket,
} from '../model/types'

export type AttachmentVariant = 'original' | 'thumb' | 'poster'

/** Адрес файла: сессия едет кукой того же origin, `<img>` и `<video>` берут его как есть. */
export function attachmentUrl(
  id: string,
  variant: AttachmentVariant,
  options: { download?: boolean } = {},
): string {
  return apiUrl(
    `/chat/attachments/${id}/${variant}${options.download ? '?download=1' : ''}`,
  )
}

export const chatApi = {
  me: (signal?: AbortSignal) => apiGet<ChatMe>('/chat/me', { signal }),
  rooms: (signal?: AbortSignal) =>
    apiGet<RoomSummary[]>('/chat/rooms', { signal }),
  room: (peer: number, signal?: AbortSignal) =>
    apiGet<RoomDetail>(`/chat/rooms/${peer}`, { signal }),
  history: (
    peer: number,
    cursor: { beforeSeq?: number; afterSeq?: number },
    signal?: AbortSignal,
  ) => {
    const params = new URLSearchParams()
    if (cursor.beforeSeq !== undefined) params.set('beforeSeq', String(cursor.beforeSeq))
    if (cursor.afterSeq !== undefined) params.set('afterSeq', String(cursor.afterSeq))
    const query = params.toString()
    return apiGet<HistoryPage>(
      `/chat/rooms/${peer}/messages${query ? `?${query}` : ''}`,
      { signal },
    )
  },
  send: (peer: number, payload: SendPayload) =>
    apiPost<ChatMessage>(`/chat/rooms/${peer}/messages`, payload),
  markRead: (peer: number, seq: number) =>
    apiPost<{ lastReadSeq: number }>(`/chat/rooms/${peer}/read`, { seq }),
  search: (peer: number, q: string, signal?: AbortSignal) =>
    apiGet<ChatMessage[]>(
      `/chat/rooms/${peer}/search?q=${encodeURIComponent(q)}`,
      { signal },
    ),
  media: (
    peer: number,
    section: MediaSection,
    beforeSeq: number | undefined,
    signal?: AbortSignal,
  ) =>
    apiGet<MediaPage>(
      `/chat/rooms/${peer}/media?section=${section}${beforeSeq ? `&beforeSeq=${beforeSeq}` : ''}`,
      { signal },
    ),
  members: (peer: number, signal?: AbortSignal) =>
    apiGet<RoomMembers>(`/chat/rooms/${peer}/members`, { signal }),
  edit: (id: number, body: string) =>
    apiPatch<ChatMessage>(`/chat/messages/${id}`, { body }),
  remove: (id: number) => apiDelete(`/chat/messages/${id}`),
  forward: (id: number, peerCabinetIds: number[]) =>
    apiPost<{ forwarded: number }>(`/chat/messages/${id}/forward`, {
      peerCabinetIds,
    }),
  readers: (id: number, signal?: AbortSignal) =>
    apiGet<ReaderView[]>(`/chat/messages/${id}/readers`, { signal }),

  startUpload: (payload: { as: UploadAs; name: string; size: number; mime: string }) =>
    apiPost<UploadTicket>('/chat/uploads', payload),
  completeUpload: (id: string) =>
    apiPost<AttachmentView>(`/chat/uploads/${id}/complete`, {}),
  cancelUpload: (id: string) => apiDelete(`/chat/uploads/${id}`),
}
