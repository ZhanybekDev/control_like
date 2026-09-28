// Повторяет `backend/src/chat/dto/chat.views.ts` — форму ответов и событий.

export type MessageKind = 'text' | 'media' | 'file' | 'task' | 'system'
export type AttachmentKind = 'image' | 'video' | 'file'
export type AttachmentStatus = 'uploading' | 'processing' | 'ready' | 'failed'

export interface CabinetRef {
  id: number
  number: string
  name: string
}

export interface PersonRef {
  userId: number
  name: string
  accountId: number | null
  hasAvatar: boolean
}

export interface AttachmentView {
  id: string
  kind: AttachmentKind
  status: AttachmentStatus
  mime: string
  size: number
  name: string
  width: number | null
  height: number | null
  durationMs: number | null
  hasThumb: boolean
  hasPoster: boolean
  failureReason: string | null
}

export interface ReplyPreview {
  id: number
  seq: number
  kind: MessageKind
  body: string
  authorName: string | null
  authorCabinetId: number | null
  deleted: boolean
  attachmentKind: AttachmentKind | null
}

export interface TaskCardView {
  id: number
  title: string
  description: string
  status: string
  deadline: string | null
  assignee: PersonRef
  assignedBy: PersonRef
  createdBy: PersonRef
  createdAt: string
  updatedAt: string
}

export interface SystemPayload {
  event: 'task_status'
  taskId: number
  taskTitle: string
  status: string
  actorName: string
}

export interface ChatMessage {
  id: number
  roomId: number
  seq: number
  clientId: string
  kind: MessageKind
  body: string
  payload: SystemPayload | null
  author: PersonRef | null
  authorCabinetId: number | null
  attachments: AttachmentView[]
  replyTo: ReplyPreview | null
  forwardedFrom: { authorName: string | null; cabinetId: number | null } | null
  task: TaskCardView | null
  taskRemoved: boolean
  editedAt: string | null
  deletedAt: string | null
  createdAt: string
}

export interface RoomSummary {
  peer: CabinetRef
  roomId: number | null
  lastMessage: ChatMessage | null
  unread: number
  peerReadSeq: number
}

export interface RoomDetail {
  roomId: number
  me: CabinetRef
  peer: CabinetRef
  myReadSeq: number
  peerReadSeq: number
}

export interface HistoryPage {
  messages: ChatMessage[]
  hasMore: boolean
}

export interface ChatMe {
  userId: number
  cabinet: CabinetRef | null
}

export interface MemberView {
  accountId: number
  userId: number | null
  name: string
  position: string | null
  hasAvatar: boolean
  online: boolean
}

export interface RoomMembers {
  me: { cabinet: CabinetRef; members: MemberView[] }
  peer: { cabinet: CabinetRef; members: MemberView[] }
}

export interface ReaderView extends PersonRef {
  cabinetId: number | null
  readAt: string
}

export type MediaSection = 'media' | 'files'

export interface MediaItem {
  attachment: AttachmentView
  messageId: number
  seq: number
  author: PersonRef | null
  authorCabinetId: number | null
  createdAt: string
}

export interface MediaPage {
  items: MediaItem[]
  hasMore: boolean
}

export interface SendPayload {
  clientId: string
  body?: string
  attachmentIds?: string[]
  replyToId?: number
}

/** Как отправляется файл: картинкой в треде или файлом. */
export type UploadAs = 'media' | 'file'

export interface UploadTicket {
  id: string
  partSize: number
  partCount: number
}

// --- события сокета ---

export interface RoomRef {
  id: number
  cabinetLowId: number
  cabinetHighId: number
}

export interface MessageEvent {
  room: RoomRef
  message: ChatMessage
}

export interface ReadEvent {
  room: RoomRef
  userId: number
  cabinetId: number
  seq: number
}

export interface TypingEvent {
  roomId: number
  userId: number
  name: string
}

export interface AttachmentEvent {
  attachment: AttachmentView
  messageId: number | null
  room: RoomRef | null
}

export interface PresenceEvent {
  userId: number
  online: boolean
}
