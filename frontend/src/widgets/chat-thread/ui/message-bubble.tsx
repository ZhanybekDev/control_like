import { Trans, useTranslation } from 'react-i18next'
import { Ban, Check, CheckCheck, Reply } from 'lucide-react'
import { cn, nameColor } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import {
  AttachmentPick,
  FileCard,
  formatClock,
  type AttachmentPicking,
  type AttachmentView,
  isDeleted,
  MediaAlbum,
  MessageText,
  quoteOf,
  type CabinetRef,
  type ChatMessage,
} from '@/entities/chat'
import { ReadersPopover } from '@/features/message-readers'
import { hasParts, isPicked, type MessageSelection } from '../lib/selection'
import { REPLY_AT_PX, useSwipeToReply } from '../lib/swipe-to-reply'
import { MessageContextMenu, MessageMenuButton } from './message-actions-menu'
import { TaskCard } from './task-card'

export interface MessageActions {
  onReply: (message: ChatMessage) => void
  onForward: (message: ChatMessage) => void
  /** Одно фото, видео или файл из сообщения — отдельным сообщением. */
  onForwardAttachment: (message: ChatMessage, attachment: AttachmentView) => void
  onCopyImage: (attachment: AttachmentView) => void
  /** Войти в выбор сообщений с этим сообщением. */
  onStartSelection: (message: ChatMessage) => void
  /** Выбор протяжкой — новый выбор целиком; null — выбор выключен. */
  onSelectMessages: (selection: MessageSelection | null) => void
  /** Одно фото или файл из альбома: войти в выбор с ним или переключить его отметку. */
  onToggleAttachment: (message: ChatMessage, attachment: AttachmentView) => void
  onToggleSelected: (message: ChatMessage) => void
  onEdit: (message: ChatMessage) => void
  onDelete: (message: ChatMessage) => void
  /** Открыть выпадашку «Кто прочитал» у сообщения; null — закрыть. */
  onReaders: (messageId: number | null) => void
  onOpenMedia: (message: ChatMessage, index: number) => void
  onJumpTo: (seq: number) => void
}

export interface BubbleContext {
  readOnly?: boolean
  inherited?: boolean
  selfId: number
  myCabinetId: number
  peerReadSeq: number
  cabinets: Map<number, CabinetRef>
  /** У какого сообщения открыта выпадашка «Кто прочитал». */
  readersOf: number | null
  /** Выбранные сообщения и вложения; null — выбор выключен. */
  selection: MessageSelection | null
  actions: MessageActions
}

// Ширину пузыря с фото или видео задаёт кадр: строки вокруг него (имя,
// «переслано от», подпись) переносятся по его ширине, а не растягивают пузырь.
// Нулевая ширина не участвует в расчёте, минимальная — растягивает до кадра.
const FIT_MEDIA = 'w-0 min-w-full'

/**
 * Пузырь сообщения. Сторона — по кабинету автора: свой кабинет справа, чужой
 * слева; внутри своего кабинета коллега подписан именем, как в группе.
 */
export function MessageBubble({
  message,
  context,
  first,
  flash,
}: {
  message: ChatMessage
  context: BubbleContext
  /** Первое в серии одного автора — с подписью. */
  first: boolean
  flash: boolean
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const { selfId, myCabinetId, peerReadSeq, cabinets, readersOf, selection, actions } = context

  const mine = message.authorCabinetId === myCabinetId
  const own = message.author?.userId === selfId
  const deleted = isDeleted(message)
  const caption = message.body.trim()
  const visual = !deleted && message.kind === 'media'
  const read = mine && peerReadSeq >= message.seq
  const swipe = useSwipeToReply(() => actions.onReply(message), !context.readOnly && !deleted && selection === null)
  const replyProgress = Math.min(swipe.shift / REPLY_AT_PX, 1)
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
  const replyColor =
    message.replyTo?.authorId == null ? null : nameColor(message.replyTo.authorId)
  const picking: AttachmentPicking | undefined =
    selection !== null && hasParts(message)
      ? {
          isPicked: (attachment) => isPicked(selection, message.id, attachment.id),
          onToggle: (attachment) => actions.onToggleAttachment(message, attachment),
        }
      : undefined
  // Свой пузырь залит `bg-primary` — на нём тон противоположной яркости.
  const tone = (id: number) => (mine ? nameColor(id).inverseText : nameColor(id).text)
  const muted = mine ? 'text-primary-foreground/70' : 'text-muted-foreground'
  const cabinetMark = (target: CabinetRef) => (
    <>
      <span className={muted}> · </span>
      <span className={tone(target.id)}>{t('chat.cabinetShort', { number: target.number })}</span>
    </>
  )

  const meta = (
    <span
      className={cn(
        'ml-auto flex shrink-0 items-center gap-1 text-[11px]',
        mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
      )}
    >
      {message.editedAt && !deleted ? <span>{t('chat.edited')}</span> : null}
      <time dateTime={message.createdAt}>{formatClock(message.createdAt, locale)}</time>
      {context.readOnly || context.inherited ? (
        <button type="button" aria-label={t('chat.readersTitle')}
          onClick={() => actions.onReaders(readersOf === message.id ? null : message.id)}>
          {t('chat.readersTitle')}
        </button>
      ) : mine ? (
        <ReadersPopover
          messageId={message.id}
          cabinets={cabinets}
          open={readersOf === message.id}
          onOpenChange={(open) => actions.onReaders(open ? message.id : null)}
          align="end"
        >
          <button
            type="button"
            aria-label={read ? t('chat.readBy') : t('chat.sent')}
            className="rounded hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {read ? (
              <CheckCheck aria-hidden className="size-3.5" />
            ) : (
              <Check aria-hidden className="size-3.5" />
            )}
          </button>
        </ReadersPopover>
      ) : null}
    </span>
  )

  return (
    <MessageContextMenu
      message={message}
      mine={mine}
      own={own}
      cabinets={cabinets}
      actions={actions}
      disabled={context.readOnly || deleted || selection !== null}
      allowNativeSelection={context.readOnly}
      scopedReaders={context.inherited}
    >
      <div
        {...swipe.handlers}
        className={cn(
          // Отступы — переменные ленты: по ним стоит колонка аватара серии.
          // Вертикаль пальца — прокрутка ленты браузером, горизонталь — свайп.
          'group relative touch-pan-y px-(--bubble-pad-x)',
          first ? 'pt-(--bubble-pad-top)' : 'pt-0.5',
        )}
      >
        <div
          className={cn(
            'flex items-end gap-2',
            mine ? 'flex-row-reverse' : 'flex-row',
            // Отпустили — пузырь возвращается плавно; пока тянут — идёт за пальцем.
            swipe.shift === 0 && 'transition-transform duration-200 ease-out',
          )}
          style={swipe.shift === 0 ? undefined : { transform: `translateX(-${swipe.shift}px)` }}
        >
          {/* Место под аватар серии: сам аватар рисует лента, чтобы он ехал по серии. */}
          <span aria-hidden className="w-8 shrink-0" />

          <article
            aria-label={own ? t('chat.yourMessage') : t('chat.messageFrom', { name: authorLabel })}
            className={cn(
              'max-w-[80%] min-w-0 rounded-2xl transition-shadow duration-300 sm:max-w-[70%]',
              visual ? 'p-1' : 'px-3 py-2',
              mine ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
              // Серия склеена у стенки, со стороны аватара: там углы малые — кроме
              // верхнего у первого сообщения. Свободная сторона скруглена целиком,
              // чтобы длинный пузырь над коротким не упирался в него острым углом.
              mine ? 'rounded-br-sm' : 'rounded-bl-sm',
              !first && (mine ? 'rounded-tr-sm' : 'rounded-tl-sm'),
              // У кадра внутри — те же малые углы у стенки: малый угол пузыря
              // минус его поле `p-1`. Иначе в углу виден клин фона.
              visual &&
                (mine
                  ? '[&_.media-frame]:rounded-r-[calc(var(--radius-sm)-var(--spacing))]'
                  : '[&_.media-frame]:rounded-l-[calc(var(--radius-sm)-var(--spacing))]'),
              flash && 'ring-2 ring-primary/60 ring-offset-2 ring-offset-background',
              // Открыто меню этого сообщения — пузырь выделен, чтобы было видно,
              // к какому из них относятся пункты.
              'group-data-[state=open]:shadow-lg group-data-[state=open]:ring-2 group-data-[state=open]:ring-primary/50',
            )}
          >
            {first ? (
              // Своё тоже подписано: справа рядом стоят и коллеги по кабинету, и без
              // подписи не видно, где кончается их серия и начинается твоя.
              <p className={cn('text-xs font-medium', visual && `${FIT_MEDIA} px-2 pt-1 pb-1`)}>
                {own ? (
                  <>
                    <span className={tone(selfId)}>{t('chat.you')}</span>
                    {/* Своё, написанное из прежнего кабинета, — на его стороне и с его номером. */}
                    {!mine && cabinet ? cabinetMark(cabinet) : null}
                  </>
                ) : message.author ? (
                  <>
                    <span className={tone(message.author.userId)}>{message.author.name}</span>
                    {cabinet ? cabinetMark(cabinet) : null}
                  </>
                ) : (
                  <span className={muted}>{t('chat.formerEmployee')}</span>
                )}
              </p>
            ) : null}

            {deleted ? null : (
              <>
                {message.forwardedFrom ? (
                  <p className={cn('text-xs', visual && `${FIT_MEDIA} px-2`, muted)}>
                    <Trans
                      i18nKey="chat.forwardedFrom"
                      values={{
                        name: message.forwardedFrom.authorName ?? t('chat.formerEmployee'),
                      }}
                      components={{
                        name: (
                          <span
                            className={cn(
                              'font-medium',
                              message.forwardedFrom.authorId === null
                                ? undefined
                                : tone(message.forwardedFrom.authorId),
                            )}
                          />
                        ),
                      }}
                    />
                    {forwardedCabinet ? cabinetMark(forwardedCabinet) : null}
                  </p>
                ) : null}

                {message.replyTo ? (
                  <button
                    type="button"
                    onClick={() => message.replyTo && actions.onJumpTo(message.replyTo.seq)}
                    className={cn(
                      'my-1 block w-full min-w-0 rounded-md border-l-2 px-2 py-1 text-left',
                      visual && 'mx-1 w-0 min-w-[calc(100%-0.5rem)]',
                      mine ? 'bg-primary-foreground/15' : 'bg-background/60',
                      replyColor
                        ? mine
                          ? replyColor.inverseBorder
                          : replyColor.border
                        : mine
                          ? 'border-primary-foreground/70'
                          : 'border-primary',
                    )}
                  >
                    <span
                      className={cn(
                        'block truncate text-xs font-medium',
                        replyColor ? (mine ? replyColor.inverseText : replyColor.text) : undefined,
                      )}
                    >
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
                    picking={picking}
                  />
                ) : null}
                {message.kind === 'file' ? (
                  <div className="space-y-1">
                    {message.attachments.map((attachment) => (
                      <div key={attachment.id} className="relative">
                        <FileCard attachment={attachment} mine={mine} />
                        {picking ? (
                          <AttachmentPick
                            picked={picking.isPicked(attachment)}
                            onToggle={() => picking.onToggle(attachment)}
                            className="items-center justify-start pl-2.5"
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {message.kind === 'task' ? (
                  message.task ? (
                    <div className="space-y-2">
                      <TaskCard card={message.task} viewerId={selfId} mine={mine} readOnly={context.readOnly} />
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
                  visual && `${FIT_MEDIA} px-2 pt-1 pb-1`,
                  message.kind !== 'text' && !visual && 'pt-1',
                )}
              >
                <p
                  data-message-text
                  className={cn(
                    'min-w-0 text-sm break-words whitespace-pre-wrap',
                    caption.includes('\n') && 'basis-full',
                  )}
                >
                  <MessageText text={message.body} mine={mine} />
                </p>
                {meta}
              </div>
            ) : (
              <div className={cn('mt-0.5 flex', visual && 'px-2 pb-1')}>{meta}</div>
            )}
          </article>

          {context.readOnly || deleted || selection !== null ? null : (
            <MessageMenuButton
              message={message}
              mine={mine}
              own={own}
              cabinets={cabinets}
              actions={actions}
              scopedReaders={context.inherited}
            />
          )}
        </div>

        {swipe.shift > 0 ? (
          <span
            aria-hidden
            className={cn(
              'absolute right-3 bottom-1 flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground transition-[scale,color] duration-150',
              replyProgress === 1 ? 'scale-110 text-primary' : 'scale-90',
            )}
            style={{ opacity: replyProgress }}
          >
            <Reply className="size-4" />
          </span>
        ) : null}
      </div>
    </MessageContextMenu>
  )
}
