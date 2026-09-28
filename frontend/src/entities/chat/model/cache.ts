import type { QueryClient } from '@tanstack/react-query'
import { chatKeys, type HistoryData } from './queries'
import type {
  AttachmentView,
  ChatMe,
  ChatMessage,
  ReplyPreview,
  RoomDetail,
  RoomRef,
} from './types'

// Та же длина цитаты, что режет сервер: иначе пересобранная на клиенте цитата
// отличалась бы от пришедшей с сервера.
const REPLY_PREVIEW_CHARS = 140

/** Кабинет по ту сторону треда — для моего кабинета из кэша `chat/me`. */
export function peerOfRoom(qc: QueryClient, room: RoomRef): number | null {
  const mine = qc.getQueryData<ChatMe>(chatKeys.me)?.cabinet?.id
  if (mine === undefined) return null
  if (room.cabinetLowId === mine) return room.cabinetHighId
  if (room.cabinetHighId === mine) return room.cabinetLowId
  return null
}

function replyPreviewOf(message: ChatMessage): ReplyPreview {
  const deleted = message.deletedAt !== null
  return {
    id: message.id,
    seq: message.seq,
    kind: message.kind,
    body: deleted ? '' : [...message.body].slice(0, REPLY_PREVIEW_CHARS).join(''),
    authorName: message.author?.name ?? null,
    authorCabinetId: message.authorCabinetId,
    deleted,
    attachmentKind: deleted ? null : (message.attachments[0]?.kind ?? null),
  }
}

/** Заменить сообщение и обновить цитаты его в ответах. */
function applyUpdate(messages: ChatMessage[], updated: ChatMessage): ChatMessage[] {
  return messages.map((message) => {
    if (message.id === updated.id) return updated
    if (message.replyTo?.id === updated.id) {
      return { ...message, replyTo: replyPreviewOf(updated) }
    }
    return message
  })
}

/**
 * Новое или изменённое сообщение — в загруженную историю треда.
 *
 * Новое дописывается к свежей странице. Дубли (ответ на отправку и событие
 * сокета приходят оба) отсекаются по id.
 */
export function upsertMessage(
  qc: QueryClient,
  peer: number,
  message: ChatMessage,
): void {
  qc.setQueryData<HistoryData>(chatKeys.history(peer), (data) => {
    if (!data || data.pages.length === 0) return data
    const known = data.pages.some((page) =>
      page.messages.some((item) => item.id === message.id),
    )
    if (known) {
      return {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          messages: applyUpdate(page.messages, message),
        })),
      }
    }
    // Сообщение из незагруженного прошлого придёт со своей страницей.
    const oldestLoaded = data.pages.at(-1)?.messages[0]?.seq
    if (oldestLoaded !== undefined && message.seq < oldestLoaded) return data
    const [newest, ...older] = data.pages
    return {
      ...data,
      pages: [{ ...newest, messages: [...newest.messages, message] }, ...older],
    }
  })
}

/** Файл дообработался — постер, размеры, перекодированный оригинал. */
export function patchAttachment(
  qc: QueryClient,
  peer: number,
  messageId: number,
  attachment: AttachmentView,
): void {
  qc.setQueryData<HistoryData>(chatKeys.history(peer), (data) => {
    if (!data) return data
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        messages: page.messages.map((message) =>
          message.id === messageId
            ? {
                ...message,
                attachments: message.attachments.map((item) =>
                  item.id === attachment.id ? attachment : item,
                ),
              }
            : message,
        ),
      })),
    }
  })
}

/** Удалённое у себя — сразу, не дожидаясь события сокета. */
export function markDeleted(qc: QueryClient, peer: number, messageId: number): void {
  const data = qc.getQueryData<HistoryData>(chatKeys.history(peer))
  const message = data?.pages
    .flatMap((page) => page.messages)
    .find((item) => item.id === messageId)
  if (!message) return
  upsertMessage(qc, peer, {
    ...message,
    body: '',
    attachments: [],
    task: null,
    deletedAt: new Date().toISOString(),
  })
}

/** Вторая галочка и мой курсор — из события прочтения. */
export function applyRead(
  qc: QueryClient,
  peer: number,
  read: { userId: number; cabinetId: number; seq: number },
): void {
  const me = qc.getQueryData<ChatMe>(chatKeys.me)
  qc.setQueryData<RoomDetail>(chatKeys.room(peer), (room) => {
    if (!room) return room
    return {
      ...room,
      peerReadSeq:
        read.cabinetId === peer ? Math.max(room.peerReadSeq, read.seq) : room.peerReadSeq,
      myReadSeq:
        read.userId === me?.userId ? Math.max(room.myReadSeq, read.seq) : room.myReadSeq,
    }
  })
}

/** Сообщения загруженной истории по возрастанию `seq`. */
export function flattenHistory(data: HistoryData | undefined): ChatMessage[] {
  if (!data) return []
  // Сортировка, а не склейка страниц: события сокета от параллельных отправок
  // могут прийти не по порядку номеров.
  return data.pages
    .flatMap((page) => page.messages)
    .sort((a, b) => a.seq - b.seq)
}
