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
  RoomTasksPage,
  CabinetRef,
  ForwardPayload,
  SendPayload,
  SendTaskPayload,
  UploadAs,
  StartUploadResult,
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
  sendObserved: (roomId: number, payload: SendPayload) =>
    apiPost<ChatMessage>(`/chat/observed-rooms/${roomId}/messages`, payload),
  sendTask: (peer: number, payload: SendTaskPayload) =>
    apiPost<ChatMessage>(`/chat/rooms/${peer}/tasks`, payload),
  sendTaskCard: (peer: number, payload: { clientId: string; taskId: number }) =>
    apiPost<ChatMessage>(`/chat/rooms/${peer}/task-cards`, payload),
  taskCardTargets: (taskId: number, signal?: AbortSignal) =>
    apiGet<CabinetRef[]>(`/chat/tasks/${taskId}/cabinets`, { signal }),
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
  tasks: (peer: number, beforeSeq: number | undefined, signal?: AbortSignal) =>
    apiGet<RoomTasksPage>(
      `/chat/rooms/${peer}/tasks${beforeSeq ? `?beforeSeq=${beforeSeq}` : ''}`,
      { signal },
    ),
  members: (peer: number, signal?: AbortSignal) =>
    apiGet<RoomMembers>(`/chat/rooms/${peer}/members`, { signal }),
  edit: (id: number, body: string) =>
    apiPatch<ChatMessage>(`/chat/messages/${id}`, { body }),
  editObserved: (roomId: number, id: number, body: string) =>
    apiPatch<ChatMessage>(`/chat/observed-rooms/${roomId}/messages/${id}`, { body }),
  removeObserved: (roomId: number, id: number) =>
    apiDelete(`/chat/observed-rooms/${roomId}/messages/${id}`),
  remove: (id: number) => apiDelete(`/chat/messages/${id}`),
  forward: (request: ForwardPayload, sourceRoomId?: number) =>
    apiPost<{ forwarded: number }>(sourceRoomId === undefined ? '/chat/messages/forward' : `/chat/observed-rooms/${sourceRoomId}/forward`, request),
  readers: (id: number, signal?: AbortSignal) =>
    apiGet<ReaderView[]>(`/chat/messages/${id}/readers`, { signal }),

  startUpload: (payload: { as: UploadAs; name: string; size: number; mime: string; sourceSha256?: string; uploadId?: string }) =>
    apiPost<StartUploadResult>('/chat/uploads', payload),
  completeUpload: (id: string) =>
    apiPost<AttachmentView>(`/chat/uploads/${id}/complete`, {}),
  cancelUpload: (id: string) => apiDelete(`/chat/uploads/${id}`),
}
