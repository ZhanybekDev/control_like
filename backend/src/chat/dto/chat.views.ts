import type {
  AttachmentKind,
  AttachmentStatus,
} from '../entities/chat-attachment.entity';
import type {
  MessageKind,
  SystemPayload,
} from '../entities/chat-message.entity';

/**
 * Что уходит клиенту. Сущности наружу не отдаются: в них ключи объектов
 * хранилища и id загрузок S3, а читателю нужны только адреса и подписи.
 * Даты — строки ISO: так же они приходят и через сокет.
 */

/** Тред в событиях сокета: по паре кабинетов клиент понимает, чей он. */
export interface RoomRef {
  id: number;
  cabinetLowId: number;
  cabinetHighId: number;
}

export interface MessageEvent {
  room: RoomRef;
  message: MessageView;
}

export interface AttachmentEvent {
  attachment: AttachmentView;
  messageId: number | null;
  room: RoomRef | null;
}

export interface CabinetRef {
  id: number;
  number: string;
  name: string;
}

export interface PersonRef {
  userId: number;
  name: string;
  accountId: number | null;
  hasAvatar: boolean;
}

export interface AttachmentView {
  id: string;
  kind: AttachmentKind;
  status: AttachmentStatus;
  mime: string;
  size: number;
  name: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  hasThumb: boolean;
  hasPoster: boolean;
  failureReason: string | null;
}

export interface ReplyPreview {
  id: number;
  seq: number;
  kind: MessageKind;
  body: string;
  /** Автор цитаты — ради цвета его имени; null, если логина больше нет. */
  authorId: number | null;
  authorName: string | null;
  authorCabinetId: number | null;
  deleted: boolean;
  /** Чем было вложение, если текста нет: «Фото», «Видео», «Файл» */
  attachmentKind: AttachmentKind | null;
}

export interface TaskCardView {
  id: number;
  title: string;
  description: string;
  status: string;
  deadline: string | null;
  assignee: PersonRef;
  assignedBy: PersonRef;
  createdBy: PersonRef;
  createdAt: string;
  updatedAt: string;
}

export interface MessageView {
  id: number;
  roomId: number;
  seq: number;
  clientId: string;
  kind: MessageKind;
  body: string;
  payload: SystemPayload | null;
  author: PersonRef | null;
  authorCabinetId: number | null;
  attachments: AttachmentView[];
  replyTo: ReplyPreview | null;
  forwardedFrom: {
    authorId: number | null;
    authorName: string | null;
    cabinetId: number | null;
  } | null;
  /** null у удалённой задачи и у сообщений без задачи. */
  task: TaskCardView | null;
  /** Сообщение было карточкой задачи, но задачу с тех пор удалили. */
  taskRemoved: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface RoomSummary {
  peer: CabinetRef;
  roomId: number | null;
  lastMessage: MessageView | null;
  unread: number;
  /** Докуда дочитал кабинет собеседника — вторая галочка у своих сообщений. */
  peerReadSeq: number;
}

export interface RoomDetail {
  roomId: number;
  me: CabinetRef;
  peer: CabinetRef;
  myReadSeq: number;
  peerReadSeq: number;
  observers: CabinetRef[];
}

export interface HistoryPage {
  messages: MessageView[];
  hasMore: boolean;
}

export interface ChatMe {
  userId: number;
  cabinet: CabinetRef | null;
  observationEnabled: boolean;
}

export interface ObservedRoom {
  roomId: number;
  first: CabinetRef;
  second: CabinetRef;
  canWrite: true;
}

export interface ObservedRoomsPage {
  rooms: ObservedRoom[];
  nextCursor: string | null;
}

export interface MemberView {
  accountId: number;
  userId: number | null;
  name: string;
  position: string | null;
  hasAvatar: boolean;
  online: boolean;
}

export interface RoomMembers {
  me: { cabinet: CabinetRef; members: MemberView[] };
  peer: { cabinet: CabinetRef; members: MemberView[] };
}

export interface ReaderView {
  userId: number;
  name: string;
  accountId: number | null;
  hasAvatar: boolean;
  cabinetId: number | null;
  readAt: string;
}

export interface MediaItem {
  attachment: AttachmentView;
  messageId: number;
  seq: number;
  author: PersonRef | null;
  authorCabinetId: number | null;
  createdAt: string;
}

export interface MediaPage {
  items: MediaItem[];
  hasMore: boolean;
}

/** Задача во вкладке «Задачи» — по её последней карточке в треде. */
export interface RoomTaskItem {
  task: TaskCardView;
  messageId: number;
  seq: number;
  author: PersonRef | null;
  authorCabinetId: number | null;
  createdAt: string;
}

export interface RoomTasksPage {
  items: RoomTaskItem[];
  hasMore: boolean;
}
