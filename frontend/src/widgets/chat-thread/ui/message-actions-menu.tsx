import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckSquare,
  Copy,
  Eye,
  Forward,
  ImageIcon,
  Link2,
  MoreHorizontal,
  Pencil,
  Reply,
  Share,
  TextSelect,
  Trash2,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  useCopyText,
} from '@/shared/ui'
import { cn, useMediaQuery } from '@/shared/lib'
import {
  isEditable,
  useReaders,
  type AttachmentView,
  type CabinetRef,
  type ChatMessage,
} from '@/entities/chat'
import { ReadersList } from '@/features/message-readers'
import { hasParts } from '../lib/selection'
import type { MessageActions } from './message-bubble'

// Меню сообщения мельче общих меню приложения: оно открывается поверх ленты
// на каждый правый клик и не должно закрывать полэкрана.
const MENU_CONTENT = 'min-w-44 rounded-lg p-1'
const MENU_ITEM = 'gap-2 rounded-md px-2 py-1.5 text-[13px] [&_svg]:size-3.5'
const MENU_SEPARATOR = '-mx-1 my-1'

const TOUCH_SCREEN = '(pointer: coarse)'
// Долгое нажатие на тексте iOS забирает себе: начинает выделение, показывает
// системное меню, и жест меню сообщения отменяется. Поэтому на сенсорном
// экране нативное выделение у сообщения выключено, а текст выделяют пунктом
// «Выделить текст». Мышью выделять можно как раньше.
const MENU_OWNS_LONG_PRESS =
  'pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]'
/** Текст сообщения, который выделяет пункт «Выделить текст» (разметка — в пузыре). */
const MESSAGE_TEXT = '[data-message-text]'

interface MenuKit {
  Item: ComponentType<{
    className?: string
    variant?: 'default' | 'destructive'
    onSelect?: (event: Event) => void
    children: ReactNode
  }>
  Separator: ComponentType<{ className?: string }>
  Sub: ComponentType<{ children: ReactNode }>
  SubTrigger: ComponentType<{ className?: string; children: ReactNode }>
  SubContent: ComponentType<{ className?: string; children: ReactNode }>
}

const DROPDOWN: MenuKit = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
}
const CONTEXT: MenuKit = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent,
}

/** Что было под курсором, когда открыли меню правой кнопкой. */
interface PointedAt {
  link: string | null
  selection: string
  /** Фото, видео или файл, по которому кликнули. */
  attachment: AttachmentView | null
}

const NOTHING_POINTED: PointedAt = { link: null, selection: '', attachment: null }

interface MenuProps {
  scopedReaders?: boolean
  message: ChatMessage
  mine: boolean
  own: boolean
  cabinets: Map<number, CabinetRef>
  actions: MessageActions
}

/** «Кто прочитал» и сколько — число появляется, как только ответит сервер. */
function ReadersTrigger({ messageId }: { messageId: number }) {
  const { t } = useTranslation()
  const readers = useReaders(messageId)
  return (
    <>
      <Eye />
      {t('chat.whoRead')}
      {readers.data && readers.data.length > 0 ? (
        <span className="ml-auto pl-2 text-xs text-muted-foreground tabular-nums">
          {readers.data.length}
        </span>
      ) : null}
    </>
  )
}

/**
 * Пункты меню сообщения — одни и те же в меню «⋯» и в меню правой кнопки.
 *
 * Ответ, правка и «Кто прочитал» у галочек переводят фокус. Пока меню
 * открыто, его ловушка фокуса не отпускает, а при закрытии Radix вернул бы
 * фокус на кнопку или сообщение, и набранный текст с Enter ушли бы мимо поля.
 * Поэтому такие пункты срабатывают уже после закрытия меню.
 */
function ActionItems({
  kit: { Item, Separator, Sub, SubTrigger, SubContent },
  message,
  mine,
  own,
  cabinets,
  actions,
  pointed,
  afterClose,
  onSelectText,
  scopedReaders,
}: MenuProps & {
  kit: MenuKit
  pointed: PointedAt
  afterClose: (action: () => void) => void
  /** Есть только в меню долгого нажатия на сенсорном экране. */
  onSelectText?: () => void
}) {
  const { t } = useTranslation()
  const copyText = useCopyText()
  const touchScreen = useMediaQuery(TOUCH_SCREEN)
  const text = pointed.selection || message.body.trim()
  const images = message.attachments.filter((attachment) => attachment.kind === 'image')
  // По правому клику — то фото, на котором курсор; из «⋯» — единственное.
  const image =
    pointed.attachment?.kind === 'image'
      ? pointed.attachment
      : images.length === 1 && message.attachments.length === 1
        ? images[0]
        : null
  const separate =
    pointed.attachment !== null &&
    pointed.attachment.status === 'ready' &&
    message.attachments.length > 1
      ? pointed.attachment
      : null

  return (
    <>
      {pointed.link ? (
        <>
          <Item className={MENU_ITEM} onSelect={() => copyText(pointed.link ?? '')}>
            <Link2 />
            {t('chat.copyLink')}
          </Item>
          <Separator className={MENU_SEPARATOR} />
        </>
      ) : null}
      <Item className={MENU_ITEM} onSelect={() => afterClose(() => actions.onReply(message))}>
        <Reply />
        {t('chat.reply')}
      </Item>
      <Item className={MENU_ITEM} onSelect={() => actions.onForward(message)}>
        <Forward />
        {t('chat.forward')}
      </Item>
      {separate ? (
        <Item
          className={MENU_ITEM}
          onSelect={() => actions.onForwardAttachment(message, separate)}
        >
          <Share />
          {t(`chat.forwardOne.${separate.kind}`)}
        </Item>
      ) : null}
      {image && image.status === 'ready' ? (
        <Item className={MENU_ITEM} onSelect={() => actions.onCopyImage(image)}>
          <ImageIcon />
          {t('chat.copyPhoto')}
        </Item>
      ) : null}
      {text ? (
        <Item className={MENU_ITEM} onSelect={() => copyText(text)}>
          <Copy />
          {pointed.selection ? t('chat.copySelection') : t('chat.copy')}
        </Item>
      ) : null}
      {onSelectText && message.body.trim() !== '' && message.kind !== 'task' ? (
        <Item className={MENU_ITEM} onSelect={() => afterClose(onSelectText)}>
          <TextSelect />
          {t('chat.selectText')}
        </Item>
      ) : null}
      <Item className={MENU_ITEM} onSelect={() => afterClose(() => actions.onStartSelection(message))}>
        <CheckSquare />
        {t('chat.select')}
      </Item>
      {pointed.attachment && hasParts(message) ? (
        <Item
          className={MENU_ITEM}
          onSelect={() => {
            const attachment = pointed.attachment
            if (attachment) afterClose(() => actions.onToggleAttachment(message, attachment))
          }}
        >
          <CheckSquare />
          {t(`chat.selectOne.${pointed.attachment.kind}`)}
        </Item>
      ) : null}
      {scopedReaders ? (
        <Item className={MENU_ITEM} onSelect={() => afterClose(() => actions.onReaders(message.id))}>
          <Eye />{t('chat.whoRead')}
        </Item>
      ) : mine && touchScreen ? (
        // Подменю на узком экране уходит за край: список открывается окном у
        // галочек сообщения, как по нажатию на них.
        <Item className={MENU_ITEM} onSelect={() => afterClose(() => actions.onReaders(message.id))}>
          <ReadersTrigger messageId={message.id} />
        </Item>
      ) : mine ? (
        <Sub>
          <SubTrigger className={MENU_ITEM}>
            <ReadersTrigger messageId={message.id} />
          </SubTrigger>
          <SubContent className="w-72 rounded-lg p-0">
            <ReadersList messageId={message.id} cabinets={cabinets} />
          </SubContent>
        </Sub>
      ) : null}
      {own ? (
        <>
          <Separator className={MENU_SEPARATOR} />
          {isEditable(message) ? (
            <Item className={MENU_ITEM} onSelect={() => afterClose(() => actions.onEdit(message))}>
              <Pencil />
              {t('common.edit')}
            </Item>
          ) : null}
          <Item
            className={MENU_ITEM}
            variant="destructive"
            onSelect={() => actions.onDelete(message)}
          >
            <Trash2 />
            {t('common.delete')}
          </Item>
        </>
      ) : null}
    </>
  )
}

/** Действие «после закрытия меню» — вместо возврата фокуса, см. ActionItems. */
function useAfterClose() {
  const pending = useRef<(() => void) | null>(null)
  return {
    schedule: (action: () => void) => {
      pending.current = action
    },
    onCloseAutoFocus: (event: Event) => {
      const action = pending.current
      if (!action) return
      pending.current = null
      event.preventDefault()
      action()
    },
  }
}

/** Кнопка «⋯» у пузыря: видна при наведении, на сенсорном экране — всегда. */
export function MessageMenuButton(props: MenuProps) {
  const { t } = useTranslation()
  const afterClose = useAfterClose()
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
        align={props.mine ? 'end' : 'start'}
        className={MENU_CONTENT}
        onCloseAutoFocus={afterClose.onCloseAutoFocus}
      >
        <ActionItems
          {...props}
          kit={DROPDOWN}
          pointed={NOTHING_POINTED}
          afterClose={afterClose.schedule}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Меню правой кнопкой (на телефоне — долгим нажатием) по всей строке
 * сообщения. Нажали на ссылку — первым идёт «Копировать ссылку»; на фото,
 * видео или файл из нескольких — его можно переслать отдельно, фото —
 * скопировать; выделен текст — копируется выделенное.
 *
 * На сенсорном экране «Выделить текст» включает у сообщения нативное
 * выделение и выделяет весь текст — дальше маркеры браузера. Сняли выделение
 * или увели его из сообщения — долгое нажатие снова открывает меню.
 */
export function MessageContextMenu({
  children,
  disabled,
  allowNativeSelection = false,
  ...props
}: MenuProps & { children: ReactNode; disabled: boolean; allowNativeSelection?: boolean }) {
  const afterClose = useAfterClose()
  const [pointed, setPointed] = useState<PointedAt>(NOTHING_POINTED)
  const touchScreen = useMediaQuery(TOUCH_SCREEN)
  const [selectingText, setSelectingText] = useState(false)
  const rowRef = useRef<HTMLElement>(null)

  // Выделять можно только после рендера без `select-none`: с ним браузер
  // диапазон не покажет.
  useEffect(() => {
    if (!selectingText) return
    const row = rowRef.current
    const text = row?.querySelector(MESSAGE_TEXT)
    const selection = window.getSelection()
    if (!row || !text || !selection) {
      setSelectingText(false)
      return
    }
    const range = document.createRange()
    range.selectNodeContents(text)
    selection.removeAllRanges()
    selection.addRange(range)
    const leaveWhenDeselected = () => {
      const current = window.getSelection()
      if (!current || current.isCollapsed || !row.contains(current.anchorNode)) {
        setSelectingText(false)
      }
    }
    document.addEventListener('selectionchange', leaveWhenDeselected)
    return () => document.removeEventListener('selectionchange', leaveWhenDeselected)
  }, [selectingText])

  const remember = (event: MouseEvent<HTMLElement>) => {
    const target = event.target instanceof Element ? event.target : null
    const link = target?.closest('a[href]')
    const attachmentId = target?.closest<HTMLElement>('[data-attachment-id]')?.dataset.attachmentId
    const selection = window.getSelection()
    const inside =
      selection !== null &&
      selection.rangeCount > 0 &&
      event.currentTarget.contains(selection.getRangeAt(0).commonAncestorContainer)
    const attachment =
      props.message.attachments.find((item) => item.id === attachmentId) ?? null
    setPointed({
      link: link instanceof HTMLAnchorElement ? link.href : null,
      selection: inside ? selection.toString().trim() : '',
      attachment,
    })
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        ref={rowRef}
        asChild
        disabled={disabled || selectingText}
        onContextMenu={remember}
        className={cn(!selectingText && !allowNativeSelection && MENU_OWNS_LONG_PRESS)}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className={MENU_CONTENT} onCloseAutoFocus={afterClose.onCloseAutoFocus}>
        <ActionItems
          {...props}
          kit={CONTEXT}
          pointed={pointed}
          afterClose={afterClose.schedule}
          onSelectText={touchScreen ? () => setSelectingText(true) : undefined}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}
