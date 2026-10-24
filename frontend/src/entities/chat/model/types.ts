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
  /** Автор цитаты — ради цвета имени; null, если логина больше нет. */
  authorId: number | null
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
  forwardedFrom: {
    authorId: number | null
    authorName: string | null
    cabinetId: number | null
  } | null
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
  observers?: CabinetRef[]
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
  observationEnabled?: boolean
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

/** Задача во вкладке «Задачи» — по её последней карточке в треде. */
export interface RoomTaskItem {
  task: TaskCardView
  messageId: number
  seq: number
  author: PersonRef | null
  authorCabinetId: number | null
  createdAt: string
}

export interface RoomTasksPage {
  items: RoomTaskItem[]
  hasMore: boolean
}

/** Из сообщения — только эти вложения: фото из альбома, файл из пачки. */
export interface ForwardPart {
  messageId: number
  attachmentIds: string[]
}

/** Что переслать: сообщения треда, из некоторых — только часть вложений. */
export interface ForwardSource {
  messageIds: number[]
  parts?: ForwardPart[]
}

export interface ForwardPayload extends ForwardSource {
  peerCabinetIds: number[]
  observedRoomIds?: number[]
  /** Своё слово — отдельным сообщением сразу под пересланным. */
  comment?: string
}

export interface SendPayload {
  clientId: string
  body?: string
  attachmentIds?: string[]
  replyToId?: number
}

/** Новая задача сотруднику кабинета-собеседника — уходит в тред карточкой. */
export interface SendTaskPayload {
  clientId: string
  assigneeId: number
  title: string
  description?: string
  /** Конец выбранного дня, ISO. */
  deadline?: string
  attachmentIds?: string[]
}

/** Как отправляется файл: картинкой в треде или файлом. */
export type UploadAs = 'media' | 'file'

export interface UploadTicket {
  id: string
  partSize: number
  partCount: number
}

export type StartUploadResult = (UploadTicket & { status?: 'need_upload' }) | {
  status: 'attached'
  attachment: AttachmentView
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
