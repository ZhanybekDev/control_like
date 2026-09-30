import type { TFunction } from 'i18next'
import { APP_TIME_ZONE } from '@/shared/lib'
import type {
  AttachmentKind,
  CabinetRef,
  ChatMessage,
  MessageKind,
  ReplyPreview,
} from '../model/types'

const BYTES_IN_KB = 1024

/** «4,2 МБ» — размер файла для подписи. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= BYTES_IN_KB && unit < units.length - 1) {
    value /= BYTES_IN_KB
    unit += 1
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1
  return `${value.toLocaleString(locale, { maximumFractionDigits: digits })} ${units[unit]}`
}

/** «1:05» — длительность видео. */
export function formatDuration(ms: number | null): string {
  const total = Math.max(0, Math.round((ms ?? 0) / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** «14:05» по Бишкеку — время одно у всех, что бы ни стояло в браузере. */
export function formatClock(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: APP_TIME_ZONE,
  })
}

// Один на модуль: лента сверяет дни у каждого загруженного сообщения, а
// создать форматтер заметно дороже, чем им отформатировать.
const DAY_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Календарный день по Бишкеку: «2026-09-28». */
export function dayKey(date: Date): string {
  return DAY_KEY_FORMAT.format(date)
}

/** «Сегодня», «Вчера» или дата — разделитель дней в треде. */
export function dayLabel(
  iso: string,
  t: TFunction,
  locale: string,
  now = new Date(),
): string {
  const at = new Date(iso)
  const key = dayKey(at)
  if (key === dayKey(now)) return t('chat.today')
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  if (key === dayKey(yesterday)) return t('chat.yesterday')
  const sameYear =
    dayKey(at).slice(0, 4) === dayKey(now).slice(0, 4)
  return at.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric',
    timeZone: APP_TIME_ZONE,
  })
}

const DAY_MS = 24 * 60 * 60 * 1000
const DAYS_IN_WEEK = 7
const DAYS_IN_TWO_WEEKS = 14

/** Сколько календарных дней по Бишкеку прошло от `at` до `now`. */
function daysAgo(at: Date, now: Date): number {
  const start = Date.parse(`${dayKey(at)}T00:00:00Z`)
  const end = Date.parse(`${dayKey(now)}T00:00:00Z`)
  return Math.round((end - start) / DAY_MS)
}

/**
 * Когда это было — как говорят люди: «сегодня, 14:05», «вчера, 18:30»,
 * «в четверг, 09:12», «неделю назад», а давнее — точной датой.
 */
export function whenLabel(
  iso: string,
  t: TFunction,
  locale: string,
  now = new Date(),
): string {
  const at = new Date(iso)
  const time = formatClock(iso, locale)
  const days = Math.max(0, daysAgo(at, now))
  if (days === 0) return t('chat.when.today', { time })
  if (days === 1) return t('chat.when.yesterday', { time })
  if (days < DAYS_IN_WEEK) {
    const weekday = new Date(`${dayKey(at)}T00:00:00Z`).getUTCDay()
    return t(`chat.when.weekday.${weekday}`, { time })
  }
  if (days < DAYS_IN_TWO_WEEKS) return t('chat.when.weekAgo')
  const sameYear = dayKey(at).slice(0, 4) === dayKey(now).slice(0, 4)
  const date = at.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric',
    timeZone: APP_TIME_ZONE,
  })
  return t('chat.when.date', { date, time })
}

/** Полная дата и время — подсказкой к «неделю назад» и прочим округлениям. */
export function exactWhen(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: APP_TIME_ZONE,
  })
}

/** Время последнего сообщения в списке тредов: сегодня — часы, раньше — дата. */
export function shortWhen(iso: string, locale: string, now = new Date()): string {
  const at = new Date(iso)
  if (dayKey(at) === dayKey(now)) return formatClock(iso, locale)
  return at.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    timeZone: APP_TIME_ZONE,
  })
}

export function isDeleted(message: ChatMessage): boolean {
  return message.deletedAt !== null
}

const EDITABLE: readonly MessageKind[] = ['text', 'media', 'file']

/** Текст и подпись к файлам правятся; пересланное, голос и задача — нет. */
export function isEditable(message: ChatMessage): boolean {
  return (
    !isDeleted(message) &&
    message.forwardedFrom === null &&
    EDITABLE.includes(message.kind)
  )
}

function attachmentLabel(kind: AttachmentKind | null, t: TFunction): string {
  switch (kind) {
    case 'image':
      return t('chat.preview.photo')
    case 'video':
      return t('chat.preview.video')
    case 'file':
      return t('chat.preview.file')
    default:
      return ''
  }
}

/** Строка о сообщении — в списке тредов и в панели ответа. */
export function previewOf(message: ChatMessage, t: TFunction): string {
  if (isDeleted(message)) return t('chat.deleted')
  const caption = message.body.trim()
  switch (message.kind) {
    case 'task':
      return t('chat.preview.task', { title: message.task?.title ?? caption })
    case 'file':
      return `📎 ${caption || message.attachments[0]?.name || t('chat.preview.file')}`
    case 'media': {
      const video = message.attachments.every((item) => item.kind === 'video')
      const icon = video ? '🎬' : '📷'
      if (caption) return `${icon} ${caption}`
      return message.attachments.length > 1
        ? `${icon} ${t('chat.preview.album', { count: message.attachments.length })}`
        : `${icon} ${attachmentLabel(message.attachments[0]?.kind ?? null, t)}`
    }
    case 'system':
      return systemText(message, t)
    default:
      return caption
  }
}

/** «29.09.2026, 14:05» — точная отметка времени для копии переписки. */
function stampOf(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: APP_TIME_ZONE,
  })
}

/**
 * Выбранные сообщения — текстом для буфера обмена. Одно — как есть; несколько
 * — каждое с автором, кабинетом и временем, иначе в копии не понять, кто что
 * сказал. Фото, файлы и задачи — строкой, как в списке тредов.
 */
export function selectionText(
  messages: ChatMessage[],
  t: TFunction,
  locale: string,
  cabinets: Map<number, CabinetRef>,
): string {
  if (messages.length === 1) return previewOf(messages[0], t)
  return messages
    .map((message) => {
      const name = message.author?.name ?? t('chat.formerEmployee')
      const cabinet =
        message.authorCabinetId === null ? undefined : cabinets.get(message.authorCabinetId)
      const who = cabinet
        ? t('chat.authorWithCabinet', { name, number: cabinet.number })
        : name
      return `${who}, ${stampOf(message.createdAt, locale)}\n${previewOf(message, t)}`
    })
    .join('\n\n')
}

/** Цитата в ответе: текст, а без текста — чем было вложение. */
export function quoteOf(reply: ReplyPreview, t: TFunction): string {
  if (reply.deleted) return t('chat.deleted')
  if (reply.kind === 'task') return t('chat.preview.task', { title: reply.body })
  return reply.body.trim() || attachmentLabel(reply.attachmentKind, t)
}

/** Системная строка треда на языке читателя. */
export function systemText(message: ChatMessage, t: TFunction): string {
  const payload = message.payload
  if (payload?.event === 'task_status') {
    return t('chat.system.taskStatus', {
      actor: payload.actorName,
      title: payload.taskTitle,
      status: t(`tasks.status.${payload.status}`),
    })
  }
  return message.body
}

/** Сторона треда: свой кабинет справа, чужой слева. */
export function isFromMyCabinet(
  message: ChatMessage,
  myCabinetId: number,
): boolean {
  return message.authorCabinetId === myCabinetId
}

/**
 * Адрес треда с кабинетом: `/chats/1` — кабинет № 1, как его называют люди,
 * а не внутренний id. Номер может содержать буквы («7а»), поэтому кодируется.
 */
export function chatPath(cabinetNumber: string): string {
  return `/chats/${encodeURIComponent(cabinetNumber)}`
}
