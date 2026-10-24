import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, Info, Loader2, Search, TriangleAlert, Upload, X } from 'lucide-react'
import { reportFocus, useRealtimeConnected } from '@/shared/api'
import { cn, shortPersonName, useAttention } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { Button, ConfirmDialog, Input, useCopyText, useToast } from '@/shared/ui'
import { cabinetLabel, useCabinets } from '@/entities/cabinet'
import {
  attachmentUrl,
  copyImageToClipboard,
  flattenHistory,
  MediaViewer,
  previewOf,
  selectionText,
  useChatMe,
  useDeleteMessage,
  useHistory,
  useMarkRead,
  usePendingUploads,
  useRoom,
  useRoomMembers,
  useBackToChatList,
  useTypists,
  type AttachmentView,
  type CabinetRef,
  type ChatMessage,
  type ForwardSource,
  type TaskCardView,
} from '@/entities/chat'
import { ForwardDialog } from '@/features/forward-message'
import { MessageComposer, type ComposerContext } from '@/features/send-message'
import { SendTaskDialog } from '@/features/send-task-to-cabinet'
import { RoomInfoSheet } from '@/widgets/chat-room-info'
import {
  canSelect,
  forwardSource,
  selectedCount,
  selectedParts,
  toggleAttachment,
  toggleMessage,
  type MessageSelection,
} from '../lib/selection'
import type { BubbleContext, MessageActions } from './message-bubble'
import { SearchPanel } from './search-panel'
import { SelectionBar } from './selection-bar'
import { TaskCard } from './task-card'
import { Transcript, type TranscriptHandle } from './transcript'

// Прочитано то, что на экране, пока человек смотрит в окно (useAttention), —
// сразу, без выдержки. Пауза лишь склеивает серию отметок при прокрутке.
const MARK_READ_DEBOUNCE_MS = 250
// В шапке — кто сидит в кабинете собеседника, а не «сколько»: трое по имени,
// остальные числом, чтобы строка не уходила за край.
const HEADER_NAMES = 3
// Прыжок к цитате из далёкого прошлого догружает историю, но не бесконечно.
const MAX_PAGES_TO_REVEAL = 20

/** Куда вставка файла не уходит: в другое поле ввода вставляется его текст. */
function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement)
  )
}

function describeTypists(names: string[], t: TFunction): string {
  if (names.length === 0) return ''
  if (names.length === 1) return t('chat.typing.one', { name: names[0] })
  if (names.length === 2) return t('chat.typing.two', { first: names[0], second: names[1] })
  return t('chat.typing.many', { count: names.length })
}

/** Тред пары кабинетов: шапка, лента, composer и все диалоги вокруг них. */
export function ChatThread({ peer }: { peer: number }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const { toast } = useToast()
  const copyText = useCopyText()
  const me = useChatMe()
  const allCabinets = useCabinets()
  const room = useRoom(peer)
  const history = useHistory(peer)
  // Кто сидит в кабинете собеседника — под его названием в шапке.
  const members = useRoomMembers(peer, true)
  const backToList = useBackToChatList()
  const connected = useRealtimeConnected()
  const attentive = useAttention()
  const markRead = useMarkRead(peer)
  const remove = useDeleteMessage(peer)
  const uploads = usePendingUploads()
  const transcript = useRef<TranscriptHandle>(null)

  const roomId = room.data?.roomId ?? null
  const selfId = me.data?.userId
  const messages = useMemo(() => flattenHistory(history.data), [history.data])
  const typists = useTypists(roomId, selfId)

  const [context, setContext] = useState<ComposerContext | null>(null)
  const [forwarding, setForwarding] = useState<ForwardSource | null>(null)
  // Выбранные сообщения и вложения из альбомов; null — выбор выключен.
  const [selection, setSelection] = useState<MessageSelection | null>(null)
  const [deleting, setDeleting] = useState<ChatMessage | null>(null)
  const [readersOf, setReadersOf] = useState<number | null>(null)
  const [viewer, setViewer] = useState<{ items: AttachmentView[]; index: number; caption: string } | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)

  // Полоса «Новые сообщения» — по курсору на момент открытия треда, а не по
  // текущему: иначе она уезжала бы вниз по мере чтения.
  const [firstUnreadSeq, setFirstUnreadSeq] = useState<number | null>(null)
  const [unreadFor, setUnreadFor] = useState<number | null>(null)
  if (room.data && unreadFor !== peer && history.data) {
    setUnreadFor(peer)
    const first = messages.find(
      (message) =>
        message.seq > room.data.myReadSeq &&
        message.authorCabinetId !== room.data.me.id,
    )
    setFirstUnreadSeq(first?.seq ?? null)
  }

  // «Смотрю в этот тред» сервер слышит, только пока человек у окна: в фоне
  // или после 15 секунд простоя о новых сообщениях снова нужно уведомлять.
  useEffect(() => {
    if (roomId === null || !attentive) return
    reportFocus(roomId)
    return () => reportFocus(null)
  }, [roomId, attentive])

  const [visibleSeq, setVisibleSeq] = useState(0)
  const myReadSeq = room.data?.myReadSeq ?? 0
  const markReadRef = useRef(markRead.mutate)
  useEffect(() => {
    markReadRef.current = markRead.mutate
  })
  useEffect(() => {
    if (!attentive || visibleSeq <= myReadSeq) return
    const timer = setTimeout(() => markReadRef.current(visibleSeq), MARK_READ_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [visibleSeq, myReadSeq, attentive])

  const cabinets = useMemo(() => {
    const map = new Map<number, CabinetRef>((allCabinets.data ?? []).map(c => [c.id, c]))
    if (room.data) {
      map.set(room.data.me.id, room.data.me)
      map.set(room.data.peer.id, room.data.peer)
    }
    return map
  }, [room.data, allCabinets.data])

  // Переход к сообщению (цитата, результат поиска) — через состояние, а сам
  // поиск по ленте — в эффекте: ему нужна лента (ref) и подгрузка старых
  // страниц, а колбэки, читающие ref, нельзя класть в контекст пузырей.
  // Объект, а не номер: повторный переход к тому же сообщению — новое событие.
  const [jumpTo, setJumpTo] = useState<{ seq: number } | null>(null)
  const fetchOlderRef = useRef(history.fetchNextPage)
  useEffect(() => {
    fetchOlderRef.current = history.fetchNextPage
  })
  useEffect(() => {
    if (!jumpTo) return
    let cancelled = false
    void (async () => {
      let found = false
      for (let page = 0; page < MAX_PAGES_TO_REVEAL && !cancelled; page += 1) {
        found = transcript.current?.reveal(jumpTo.seq) ?? false
        if (found) break
        const result = await fetchOlderRef.current()
        if (!result.hasNextPage) break
      }
      if (cancelled) return
      if (!found) transcript.current?.reveal(jumpTo.seq)
      setJumpTo(null)
    })()
    return () => {
      cancelled = true
    }
  }, [jumpTo])

  const actions = useMemo<MessageActions>(
    () => ({
      onReply: (message) =>
        setContext({
          mode: 'reply',
          messageId: message.id,
          title: t('chat.replyTo', { name: message.author?.name ?? t('chat.formerEmployee') }),
          preview: previewOf(message, t),
        }),
      onForward: (message) => setForwarding({ messageIds: [message.id] }),
      onForwardAttachment: (message, attachment) =>
        setForwarding({
          messageIds: [message.id],
          parts: [{ messageId: message.id, attachmentIds: [attachment.id] }],
        }),
      onCopyImage: (attachment) => {
        copyImageToClipboard(attachmentUrl(attachment.id, 'original')).then(
          () => toast({ title: t('chat.photoCopied') }),
          (error: unknown) =>
            toast({
              variant: 'destructive',
              title: t('chat.photoCopyFailed'),
              description: error instanceof Error ? error.message : undefined,
            }),
        )
      },
      onStartSelection: (message) => setSelection(new Map([[message.id, null]])),
      onSelectMessages: setSelection,
      onToggleAttachment: (message, attachment) =>
        setSelection((current) => toggleAttachment(current, message, attachment.id)),
      // Сняли последнее — выбор закончился, как в мессенджерах.
      onToggleSelected: (message) =>
        setSelection((current) => (current === null ? current : toggleMessage(current, message))),
      onEdit: (message) =>
        setContext({
          mode: 'edit',
          messageId: message.id,
          title: t('chat.editTitle'),
          preview: previewOf(message, t),
          body: message.body,
          bodyOptional: message.kind !== 'text',
        }),
      onDelete: (message) => {
        remove.reset()
        setDeleting(message)
      },
      onReaders: setReadersOf,
      onOpenMedia: (message, index) => {
        const visual = message.attachments.filter(
          (attachment) => attachment.kind === 'image' || attachment.kind === 'video',
        )
        setViewer({ items: visual, index, caption: message.body.trim() })
      },
      onJumpTo: (seq) => setJumpTo({ seq }),
    }),
    [t, remove, toast],
  )

  // Выбранное — по порядку в треде; удалённое за время выбора выпадает.
  const selectedMessages = useMemo(
    () =>
      selection
        ? messages.filter((message) => selection.has(message.id) && canSelect(message))
        : [],
    [messages, selection],
  )

  // Esc снимает выбор, но не тот, которым закрыли окно поверх него («Переслать
  // в…»): слой Radix, закрываясь, помечает нажатие `preventDefault`.
  const selecting = selection !== null
  useEffect(() => {
    if (!selecting) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelection(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting])

  // Файл из буфера — в черновик, куда бы ни был фокус в треде: поле ввода
  // ловит вставку само, остальное (лента, шапка) — здесь.
  const addUploads = uploads.add
  const editing = context?.mode === 'edit'
  useEffect(() => {
    if (editing || selection !== null) return
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isEditable(event.target)) return
      const files = [...(event.clipboardData?.files ?? [])]
      if (files.length === 0) return
      event.preventDefault()
      addUploads(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [addUploads, editing, selection])

  const copySelection = () => {
    copyText(
      selectionText(selectedParts(selection, selectedMessages), t, locale, cabinets),
      t('chat.selection.copied', { count: selectedMessages.length }),
    )
    setSelection(null)
  }

  const bubbleContext = useMemo<BubbleContext | null>(
    () =>
      room.data && selfId !== undefined
        ? {
            selfId,
            myCabinetId: room.data.me.id,
            peerReadSeq: room.data.peerReadSeq,
            cabinets,
            readersOf,
            selection,
            actions,
          }
        : null,
    [room.data, selfId, cabinets, readersOf, selection, actions],
  )

  const renderInfoTask = useCallback(
    (card: TaskCardView) =>
      selfId === undefined ? null : (
        <TaskCard card={card} viewerId={selfId} mine={false} className="w-full" />
      ),
    [selfId],
  )

  const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')
  const onDragEnter = (event: DragEvent) => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }
  const onDragOver = (event: DragEvent) => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (event: DragEvent) => {
    if (!carriesFiles(event)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  const onDrop = (event: DragEvent) => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const files = [...event.dataTransfer.files]
    if (files.length > 0) uploads.add(files)
  }

  const peerCabinet = room.data?.peer
  const peerLabel = peerCabinet
    ? cabinetLabel(t, peerCabinet)
    : undefined
  const typingLine = describeTypists(typists, t)
  const peerNames = members.data?.peer.members.map((member) => shortPersonName(member.name))
  const peopleLine =
    peerNames === undefined
      ? ''
      : peerNames.length === 0
        ? t('chat.cabinetEmpty')
        : peerNames.slice(0, HEADER_NAMES).join(', ') +
          (peerNames.length > HEADER_NAMES ? ` +${peerNames.length - HEADER_NAMES}` : '')
  const subtitle = !connected ? t('chat.connecting') : typingLine || peopleLine

  const error = room.error ?? history.error

  return (
    <section
      className="relative flex min-h-0 flex-1 flex-col"
      aria-label={peerLabel}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium">
          <Upload aria-hidden className="size-6 text-primary" />
          {t('chat.dropToAttach')}
        </div>
      ) : null}

      <header className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('chat.backToList')}
          className="shrink-0 md:hidden"
          onClick={backToList}
        >
          <ChevronLeft className="size-5" />
        </Button>
        {searching ? (
          <Input
            autoFocus
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('chat.search.placeholder')}
            aria-label={t('chat.search.placeholder')}
            className="flex-1"
          />
        ) : (
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="min-w-0 flex-1 text-left"
          >
            <h2 className="truncate text-base font-semibold">
              {peerLabel ?? '…'}
            </h2>
            {subtitle ? (
              <p className={cn('truncate text-xs', typingLine ? 'text-primary' : 'text-muted-foreground')}>
                {subtitle}
              </p>
            ) : null}
          </button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={searching ? t('chat.search.close') : t('chat.search.open')}
          onClick={() => {
            setSearching((value) => !value)
            setSearchQuery('')
          }}
        >
          {searching ? <X /> : <Search />}
        </Button>
        <Button variant="ghost" size="icon" aria-label={t('chat.info.title')} onClick={() => setInfoOpen(true)}>
          <Info />
        </Button>
      </header>

      {me.data?.observationEnabled && (room.data?.observers?.length ?? 0) > 0 && (
        <p className="border-b bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          {t('chat.observed.visibleTo', {
            cabinets: room.data?.observers?.map(c => cabinetLabel(t, c)).join(', '),
          })}
        </p>
      )}

      {searching ? (
        <div className="shrink-0 border-b border-border/70 bg-background">
          <SearchPanel
            peer={peer}
            query={searchQuery}
            onPick={(seq) => {
              setSearching(false)
              setJumpTo({ seq })
            }}
          />
        </div>
      ) : null}

      {error ? (
        <p className="m-3 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {error.message}
        </p>
      ) : null}

      {history.isLoading || room.isLoading || !bubbleContext ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <Transcript
          ref={transcript}
          messages={messages}
          context={bubbleContext}
          firstUnreadSeq={firstUnreadSeq}
          hasOlder={history.hasNextPage}
          loadingOlder={history.isFetchingNextPage}
          onLoadOlder={() => void history.fetchNextPage()}
          onVisibleSeqChange={setVisibleSeq}
        />
      )}

      {roomId !== null ? (
        // Выбор ложится поверх поля ввода, а не вместо него: блок не меняет
        // высоту, и набранный черновик не теряется.
        <div className="relative shrink-0">
          <div inert={selection !== null} className={cn(selection !== null && 'invisible')}>
            <MessageComposer
              peer={peer}
              roomId={roomId}
              uploads={uploads}
              context={context}
              onCancelContext={() => setContext(null)}
              onSent={() => transcript.current?.scrollToEnd()}
              onCreateTask={() => setTaskOpen(true)}
            />
          </div>
          {selection !== null ? (
            <SelectionBar
              count={selectedCount(selection, selectedMessages)}
              onCopy={copySelection}
              onForward={() => setForwarding(forwardSource(selection, selectedMessages))}
              onCancel={() => setSelection(null)}
            />
          ) : null}
        </div>
      ) : null}
      {room.data ? (
        <SendTaskDialog
          open={taskOpen}
          onOpenChange={setTaskOpen}
          peer={room.data.peer}
          onSent={() => transcript.current?.scrollToEnd()}
        />
      ) : null}

      <ForwardDialog
        source={forwarding}
        onClose={() => setForwarding(null)}
        onForwarded={() => setSelection(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('chat.deleteTitle')}
        description={t('chat.deleteHint')}
        actionLabel={t('common.delete')}
        pending={remove.isPending}
        error={remove.error?.message ?? null}
        onConfirm={() => {
          if (!deleting) return
          remove.mutate(deleting.id, {
            onSuccess: () => {
              if (context?.messageId === deleting.id) setContext(null)
              setDeleting(null)
            },
          })
        }}
      />
      <MediaViewer
        items={viewer?.items ?? []}
        index={viewer?.index ?? null}
        caption={viewer?.caption}
        onIndexChange={(index) => setViewer((current) => (current ? { ...current, index } : current))}
        onClose={() => setViewer(null)}
      />
      <RoomInfoSheet
        peer={peer}
        open={infoOpen}
        onOpenChange={setInfoOpen}
        renderTask={renderInfoTask}
      />
    </section>
  )
}
