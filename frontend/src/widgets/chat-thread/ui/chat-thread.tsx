import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronLeft, Info, Loader2, Search, TriangleAlert, Upload, X } from 'lucide-react'
import { reportFocus, useRealtimeConnected } from '@/shared/api'
import { cn, usePageVisible } from '@/shared/lib'
import { Button, ConfirmDialog, Input, buttonVariants } from '@/shared/ui'
import {
  flattenHistory,
  MediaViewer,
  previewOf,
  useChatMe,
  useDeleteMessage,
  useHistory,
  useMarkRead,
  usePendingUploads,
  usePresenceStore,
  useRoom,
  useRoomMembers,
  useTypists,
  type AttachmentView,
  type CabinetRef,
  type ChatMessage,
} from '@/entities/chat'
import { ForwardDialog } from '@/features/forward-message'
import { ReadersDialog } from '@/features/message-readers'
import { MessageComposer, type ComposerContext } from '@/features/send-message'
import { RoomInfoSheet } from '@/widgets/chat-room-info'
import type { BubbleContext, MessageActions } from './message-bubble'
import { SearchPanel } from './search-panel'
import { Transcript, type TranscriptHandle } from './transcript'

// Прочитанным сообщение считается, когда оно полторы секунды на экране:
// пролистанное мимо — не прочитано.
const MARK_READ_DELAY_MS = 1500
// Прыжок к цитате из далёкого прошлого догружает историю, но не бесконечно.
const MAX_PAGES_TO_REVEAL = 20

function describeTypists(names: string[], t: TFunction): string {
  if (names.length === 0) return ''
  if (names.length === 1) return t('chat.typing.one', { name: names[0] })
  if (names.length === 2) return t('chat.typing.two', { first: names[0], second: names[1] })
  return t('chat.typing.many', { count: names.length })
}

/** Тред пары кабинетов: шапка, лента, composer и все диалоги вокруг них. */
export function ChatThread({ peer }: { peer: number }) {
  const { t } = useTranslation()
  const me = useChatMe()
  const room = useRoom(peer)
  const history = useHistory(peer)
  const members = useRoomMembers(peer, true)
  const connected = useRealtimeConnected()
  const pageVisible = usePageVisible()
  const markRead = useMarkRead(peer)
  const remove = useDeleteMessage(peer)
  const uploads = usePendingUploads()
  const transcript = useRef<TranscriptHandle>(null)

  const roomId = room.data?.roomId ?? null
  const selfId = me.data?.userId
  const messages = useMemo(() => flattenHistory(history.data), [history.data])
  const typists = useTypists(roomId, selfId)
  const online = usePresenceStore((state) => state.online)
  const seed = usePresenceStore((state) => state.seed)

  const [context, setContext] = useState<ComposerContext | null>(null)
  const [forwarding, setForwarding] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<ChatMessage | null>(null)
  const [readersOf, setReadersOf] = useState<number | null>(null)
  const [viewer, setViewer] = useState<{ items: AttachmentView[]; index: number; caption: string } | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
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

  useEffect(() => {
    if (roomId === null) return
    reportFocus(roomId)
    return () => reportFocus(null)
  }, [roomId])

  useEffect(() => {
    if (!members.data) return
    seed(
      [...members.data.me.members, ...members.data.peer.members].flatMap((member) =>
        member.userId === null ? [] : [{ userId: member.userId, online: member.online }],
      ),
    )
  }, [members.data, seed])

  const [visibleSeq, setVisibleSeq] = useState(0)
  const myReadSeq = room.data?.myReadSeq ?? 0
  const markReadRef = useRef(markRead.mutate)
  useEffect(() => {
    markReadRef.current = markRead.mutate
  })
  useEffect(() => {
    if (!pageVisible || visibleSeq <= myReadSeq) return
    const timer = setTimeout(() => markReadRef.current(visibleSeq), MARK_READ_DELAY_MS)
    return () => clearTimeout(timer)
  }, [visibleSeq, myReadSeq, pageVisible])

  const cabinets = useMemo(() => {
    const map = new Map<number, CabinetRef>()
    if (room.data) {
      map.set(room.data.me.id, room.data.me)
      map.set(room.data.peer.id, room.data.peer)
    }
    return map
  }, [room.data])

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
      onForward: (message) => setForwarding(message.id),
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
      onReaders: (message) => setReadersOf(message.id),
      onOpenMedia: (message, index) => {
        const visual = message.attachments.filter(
          (attachment) => attachment.kind === 'image' || attachment.kind === 'video',
        )
        setViewer({ items: visual, index, caption: message.body.trim() })
      },
      onJumpTo: (seq) => setJumpTo({ seq }),
    }),
    [t, remove],
  )

  const bubbleContext = useMemo<BubbleContext | null>(
    () =>
      room.data && selfId !== undefined
        ? {
            selfId,
            myCabinetId: room.data.me.id,
            peerReadSeq: room.data.peerReadSeq,
            cabinets,
            actions,
          }
        : null,
    [room.data, selfId, cabinets, actions],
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
    ? t('cabinets.label', { number: peerCabinet.number, name: peerCabinet.name })
    : undefined
  const peerMembers = members.data?.peer.members ?? []
  const peerOnline = peerMembers.filter(
    (member) => member.userId !== null && online[member.userId] === true,
  ).length
  const typingLine = describeTypists(typists, t)
  const subtitle = !connected
    ? t('chat.connecting')
    : typingLine ||
      (!members.data
        ? ''
        : peerMembers.length === 0
          ? t('chat.cabinetEmpty')
          : t('chat.onlineOf', { online: peerOnline, total: peerMembers.length }))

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
        <Link
          to="/chats"
          aria-label={t('chat.backToList')}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'shrink-0 md:hidden')}
        >
          <ChevronLeft className="size-5" />
        </Link>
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
            <p className={cn('truncate text-xs', typingLine ? 'text-primary' : 'text-muted-foreground')}>
              {subtitle}
            </p>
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
        <MessageComposer
          peer={peer}
          roomId={roomId}
          uploads={uploads}
          context={context}
          onCancelContext={() => setContext(null)}
          onSent={() => transcript.current?.scrollToEnd()}
        />
      ) : null}

      <ForwardDialog messageId={forwarding} onClose={() => setForwarding(null)} />
      <ReadersDialog messageId={readersOf} cabinets={cabinets} onClose={() => setReadersOf(null)} />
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
      <RoomInfoSheet peer={peer} open={infoOpen} onOpenChange={setInfoOpen} />
    </section>
  )
}
