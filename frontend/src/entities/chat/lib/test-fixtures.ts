import type { AttachmentView, ChatMessage } from '../model/types'

/**
 * Сообщение для тестов: обычный текст Асанова из каб. 1. Тест меняет только то,
 * что проверяет; `seq` по умолчанию равен `id`, `clientId` выводится из `id`.
 */
export function chatMessage(over: Partial<ChatMessage> = {}): ChatMessage {
  const id = over.id ?? 1
  return {
    id,
    roomId: 30,
    seq: id,
    clientId: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    kind: 'text',
    body: `сообщение ${id}`,
    payload: null,
    author: { userId: 5, name: 'Асанов Бакыт', accountId: 5, hasAvatar: false },
    authorCabinetId: 1,
    attachments: [],
    replyTo: null,
    forwardedFrom: null,
    task: null,
    taskRemoved: false,
    editedAt: null,
    deletedAt: null,
    createdAt: '2026-09-28T11:00:00.000Z',
    ...over,
  }
}

/** Готовое фото для тестов; вид и прочее — через `over`. */
export function chatAttachment(over: Partial<AttachmentView> = {}): AttachmentView {
  const id = over.id ?? 'a1'
  return {
    id,
    kind: 'image',
    status: 'ready',
    mime: 'image/jpeg',
    size: 1000,
    name: `${id}.jpg`,
    width: 800,
    height: 600,
    durationMs: null,
    hasThumb: true,
    hasPoster: false,
    failureReason: null,
    ...over,
  }
}
