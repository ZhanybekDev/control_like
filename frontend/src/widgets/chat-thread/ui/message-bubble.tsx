import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Ban,
  Check,
  CheckCheck,
  Copy,
  Eye,
  Forward,
  MoreHorizontal,
  Pencil,
  Reply,
  Trash2,
} from 'lucide-react'
import { cn } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui'
import {
  FileCard,
  formatClock,
  isDeleted,
  isEditable,
  MediaAlbum,
  PersonAvatar,
  quoteOf,
  type CabinetRef,
  type ChatMessage,
} from '@/entities/chat'
import { TaskCard } from './task-card'

export interface MessageActions {
  onReply: (message: ChatMessage) => void
  onForward: (message: ChatMessage) => void
  onEdit: (message: ChatMessage) => void
  onDelete: (message: ChatMessage) => void
  onReaders: (message: ChatMessage) => void
  onOpenMedia: (message: ChatMessage, index: number) => void
  onJumpTo: (seq: number) => void
}

export interface BubbleContext {
  selfId: number
  myCabinetId: number
  peerReadSeq: number
  cabinets: Map<number, CabinetRef>
  actions: MessageActions
}

/**
 * Пузырь сообщения. Сторона — по кабинету автора: свой кабинет справа, чужой
 * слева; внутри своего кабинета коллега подписан именем, как в группе.
 */
export function MessageBubble({
  message,
  context,
  continued,
  flash,
}: {
  message: ChatMessage
  context: BubbleContext
  /** Продолжение серии одного автора — без повторной подписи и аватара. */
  continued: boolean
  flash: boolean
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const { selfId, myCabinetId, peerReadSeq, cabinets, actions } = context

  const mine = message.authorCabinetId === myCabinetId
  const own = message.author?.userId === selfId
  const deleted = isDeleted(message)
  const caption = message.body.trim()
  const visual = !deleted && message.kind === 'media'
  const read = mine && peerReadSeq >= message.seq
  const cabinet =
    message.authorCabinetId === null ? undefined : cabinets.get(message.authorCabinetId)
  const authorLabel = message.author
    ? cabinet
      ? t('chat.authorWithCabinet', { name: message.author.name, number: cabinet.number })
      : message.author.name
    : t('chat.formerEmployee')
  const forwardedCabinet =
    message.forwardedFrom?.cabinetId == null
      ? undefined
      : cabinets.get(message.forwardedFrom.cabinetId)

  const meta = (
    <span
      className={cn(
        'ml-auto flex shrink-0 items-center gap-1 text-[10px]',
        mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
      )}
    >
      {message.editedAt && !deleted ? <span>{t('chat.edited')}</span> : null}
      <time dateTime={message.createdAt}>{formatClock(message.createdAt, locale)}</time>
      {mine ? (
        read ? (
          <button
            type="button"
            onClick={() => actions.onReaders(message)}
            aria-label={t('chat.readBy')}
            className="rounded hover:opacity-80"
          >
            <CheckCheck aria-hidden className="size-3.5" />
          </button>
        ) : (
          <Check aria-label={t('chat.sent')} className="size-3.5" />
        )
      ) : null}
    </span>
  )

  return (
    <div
      className={cn(
        'group flex items-end gap-2 px-3',
        continued ? 'pt-0.5' : 'pt-2',
        mine ? 'flex-row-reverse' : 'flex-row',
      )}
    >
      {mine ? null : continued || !message.author ? (
        <span aria-hidden className="w-8 shrink-0" />
      ) : (
        <PersonAvatar person={message.author} className="size-8 shrink-0 text-xs" />
      )}

      <article
        aria-label={own ? t('chat.yourMessage') : t('chat.messageFrom', { name: authorLabel })}
        className={cn(
          'max-w-[80%] min-w-0 rounded-2xl transition-shadow duration-300 sm:max-w-[70%]',
          visual ? 'p-1' : 'px-3 py-2',
          mine
            ? 'rounded-br-sm bg-primary text-primary-foreground'
            : 'rounded-bl-sm bg-muted text-foreground',
          flash && 'ring-2 ring-primary/60 ring-offset-2 ring-offset-background',
        )}
      >
        {!own && !continued ? (
          <p
            className={cn(
              'text-xs font-medium',
              mine ? 'text-primary-foreground/85' : 'text-primary',
              visual && 'px-2 pt-1 pb-1',
            )}
          >
            {authorLabel}
          </p>
        ) : null}

        {deleted ? null : (
          <>
            {message.forwardedFrom ? (
              <p
                className={cn(
                  'text-xs',
                  visual && 'px-2',
                  mine ? 'text-primary-foreground/80' : 'text-muted-foreground',
                )}
              >
                {t('chat.forwardedFrom', {
                  name: message.forwardedFrom.authorName ?? t('chat.formerEmployee'),
                })}
                {forwardedCabinet
                  ? ` · ${t('chat.cabinetShort', { number: forwardedCabinet.number })}`
                  : ''}
              </p>
            ) : null}

            {message.replyTo ? (
              <button
                type="button"
                onClick={() => message.replyTo && actions.onJumpTo(message.replyTo.seq)}
                className={cn(
                  'my-1 block w-full min-w-0 rounded-md border-l-2 px-2 py-1 text-left',
                  visual && 'mx-1 w-[calc(100%-0.5rem)]',
                  mine
                    ? 'border-primary-foreground/70 bg-primary-foreground/15'
                    : 'border-primary bg-background/60',
                )}
              >
                <span className="block truncate text-xs font-medium">
                  {message.replyTo.authorName ?? t('chat.formerEmployee')}
                </span>
                <span
                  className={cn(
                    'block truncate text-xs',
                    mine ? 'text-primary-foreground/80' : 'text-muted-foreground',
                    message.replyTo.deleted && 'italic',
                  )}
                >
                  {quoteOf(message.replyTo, t)}
                </span>
              </button>
            ) : null}

            {message.kind === 'media' ? (
              <MediaAlbum
                attachments={message.attachments}
                onOpen={(index) => actions.onOpenMedia(message, index)}
              />
            ) : null}
            {message.kind === 'file' ? (
              <div className="space-y-1">
                {message.attachments.map((attachment) => (
                  <FileCard key={attachment.id} attachment={attachment} mine={mine} />
                ))}
              </div>
            ) : null}
            {message.kind === 'task' ? (
              message.task ? (
                <div className="space-y-2">
                  <TaskCard card={message.task} viewerId={selfId} mine={mine} />
                  {message.attachments.some((a) => a.kind === 'image' || a.kind === 'video') ? (
                    <MediaAlbum
                      attachments={message.attachments.filter(
                        (a) => a.kind === 'image' || a.kind === 'video',
                      )}
                      onOpen={(index) => actions.onOpenMedia(message, index)}
                    />
                  ) : null}
                  {message.attachments
                    .filter((a) => a.kind === 'file')
                    .map((attachment) => (
                      <FileCard key={attachment.id} attachment={attachment} mine={mine} />
                    ))}
                </div>
              ) : (
                <p className="text-sm italic opacity-80">{t('chat.task.removed')}</p>
              )
            ) : null}
          </>
        )}

        {deleted ? (
          <div className="flex flex-wrap items-end gap-x-2">
            <p
              className={cn(
                'flex min-w-0 items-center gap-1.5 text-sm italic',
                mine ? 'text-primary-foreground/80' : 'text-muted-foreground',
              )}
            >
              <Ban aria-hidden className="size-3.5 shrink-0" />
              {t('chat.deleted')}
            </p>
            {meta}
          </div>
        ) : message.kind !== 'task' && (caption !== '' || message.kind === 'text') ? (
          <div
            className={cn(
              'flex flex-wrap items-end gap-x-2 gap-y-0.5',
              visual && 'px-2 pt-1 pb-1',
              message.kind !== 'text' && !visual && 'pt-1',
            )}
          >
            <p
              className={cn(
                'min-w-0 text-sm break-words whitespace-pre-wrap',
                caption.includes('\n') && 'basis-full',
              )}
            >
              {message.body}
            </p>
            {meta}
          </div>
        ) : (
          <div className={cn('mt-0.5 flex', visual && 'px-2 pb-1')}>{meta}</div>
        )}
      </article>

      {deleted ? null : (
        <MessageMenu message={message} mine={mine} own={own} actions={actions} />
      )}
    </div>
  )
}

function MessageMenu({
  message,
  mine,
  own,
  actions,
}: {
  message: ChatMessage
  mine: boolean
  own: boolean
  actions: MessageActions
}) {
  const { t } = useTranslation()
  const text = message.body.trim()
  // Ответ и правка переводят фокус в поле ввода. Пока меню открыто, его
  // ловушка фокуса не отпускает, а при закрытии Radix вернул бы фокус на кнопку
  // меню — и набранный текст с Enter ушли бы мимо поля. Поэтому такие пункты
  // срабатывают уже после закрытия меню, вместо возврата фокуса.
  const afterClose = useRef<(() => void) | null>(null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('chat.actions')}
          className="mb-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity outline-none group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:opacity-100 pointer-coarse:opacity-100"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align={mine ? 'end' : 'start'}
        className="w-48"
        onCloseAutoFocus={(event) => {
          const action = afterClose.current
          if (!action) return
          afterClose.current = null
          event.preventDefault()
          action()
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            afterClose.current = () => actions.onReply(message)
          }}
        >
          <Reply />
          {t('chat.reply')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onForward(message)}>
          <Forward />
          {t('chat.forward')}
        </DropdownMenuItem>
        {text ? (
          <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(text)}>
            <Copy />
            {t('chat.copy')}
          </DropdownMenuItem>
        ) : null}
        {mine ? (
          <DropdownMenuItem onSelect={() => actions.onReaders(message)}>
            <Eye />
            {t('chat.whoRead')}
          </DropdownMenuItem>
        ) : null}
        {own ? (
          <>
            <DropdownMenuSeparator />
            {isEditable(message) ? (
              <DropdownMenuItem
                onSelect={() => {
                  afterClose.current = () => actions.onEdit(message)
                }}
              >
                <Pencil />
                {t('common.edit')}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(message)}>
              <Trash2 />
              {t('common.delete')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
