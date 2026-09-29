import type { ChatMessage, ForwardSource } from '@/entities/chat'

/**
 * Выбор в треде: по id сообщения — оно целиком (`null`) или только эти его
 * вложения. Пустого выбора не бывает: снята последняя отметка — выбор
 * выключен (`null` вместо всей карты).
 */
export type MessageSelection = ReadonlyMap<number, ReadonlySet<string> | null>

/** Выбрать можно живое сообщение: системные строки и удалённые не пересылаются и не копируются. */
export function canSelect(message: ChatMessage): boolean {
  return message.kind !== 'system' && message.deletedAt === null
}

/** Вложения выбираются по одному там, где их несколько: альбом, пачка файлов. */
export function hasParts(message: ChatMessage): boolean {
  return (message.kind === 'media' || message.kind === 'file') && message.attachments.length > 1
}

const settled = (next: Map<number, ReadonlySet<string> | null>): MessageSelection | null =>
  next.size === 0 ? null : next

/** Эти сообщения — целиком, к тому, что уже выбрано. */
export function selectWhole(
  selection: MessageSelection | null,
  ids: readonly number[],
): MessageSelection | null {
  const next = new Map(selection ?? [])
  for (const id of ids) next.set(id, null)
  return settled(next)
}

/** Кружок у сообщения: выбрано целиком — снять, иначе (и частично) — выбрать целиком. */
export function toggleMessage(
  selection: MessageSelection | null,
  message: ChatMessage,
): MessageSelection | null {
  const next = new Map(selection ?? [])
  if (next.get(message.id) === null) next.delete(message.id)
  else next.set(message.id, null)
  return settled(next)
}

/**
 * Кружок на фото или файле. Снять одно из целиком выбранного — остаются
 * остальные; отметить все по одному — снова сообщение целиком.
 */
export function toggleAttachment(
  selection: MessageSelection | null,
  message: ChatMessage,
  attachmentId: string,
): MessageSelection | null {
  const next = new Map(selection ?? [])
  const all = message.attachments.map((attachment) => attachment.id)
  const current = next.get(message.id)
  const picked = new Set(current === null ? all : (current ?? []))
  if (picked.has(attachmentId)) picked.delete(attachmentId)
  else picked.add(attachmentId)
  if (picked.size === 0) next.delete(message.id)
  else next.set(message.id, picked.size === all.length ? null : picked)
  return settled(next)
}

/** Вложение отмечено: выбрано само или всё сообщение целиком. */
export function isPicked(
  selection: MessageSelection | null,
  messageId: number,
  attachmentId: string,
): boolean {
  const entry = selection?.get(messageId)
  return entry === null || entry?.has(attachmentId) === true
}

/**
 * Выбранное — как видит человек: сообщение с альбомом считается по фото, чтобы
 * счёт не прыгал, когда отмечаешь их по одному, а потом все.
 */
export function selectedCount(
  selection: MessageSelection | null,
  messages: readonly ChatMessage[],
): number {
  return messages.reduce((total, message) => {
    const entry = selection?.get(message.id)
    if (entry === undefined) return total
    if (entry !== null) return total + entry.size
    return total + (hasParts(message) ? message.attachments.length : 1)
  }, 0)
}

/**
 * Выбранные сообщения, как они уйдут при пересылке: частично выбранные — только
 * с отмеченными вложениями и без подписи.
 */
export function selectedParts(
  selection: MessageSelection | null,
  messages: readonly ChatMessage[],
): ChatMessage[] {
  return messages.flatMap((message) => {
    const entry = selection?.get(message.id)
    if (entry === undefined) return []
    if (entry === null) return [message]
    return [
      {
        ...message,
        body: '',
        attachments: message.attachments.filter((attachment) => entry.has(attachment.id)),
      },
    ]
  })
}

/** Что уйдёт на пересылку: сообщения по порядку треда, у частичных — их вложения. */
export function forwardSource(
  selection: MessageSelection | null,
  messages: readonly ChatMessage[],
): ForwardSource {
  const chosen = messages.filter((message) => selection?.has(message.id) === true)
  const parts = chosen.flatMap((message) => {
    const entry = selection?.get(message.id)
    if (!entry) return []
    return [
      {
        messageId: message.id,
        attachmentIds: message.attachments
          .filter((attachment) => entry.has(attachment.id))
          .map((attachment) => attachment.id),
      },
    ]
  })
  return {
    messageIds: chosen.map((message) => message.id),
    ...(parts.length > 0 ? { parts } : {}),
  }
}
