import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, Info, Loader2, Search } from 'lucide-react'
import { Button, Input, ConfirmDialog, useCopyText, useToast } from '@/shared/ui'
import { apiUrl } from '@/shared/api'
import { useIntlLocale } from '@/shared/i18n'
import { MessageComposer, type ComposerContext } from '@/features/send-message'
import { ForwardDialog } from '@/features/forward-message'
import { SelectionBar } from './selection-bar'
import {
  canSelect,
  forwardSource,
  selectedCount,
  selectedParts,
  toggleAttachment,
  toggleMessage,
  type MessageSelection,
} from '../lib/selection'
import { cabinetLabel, useCabinets } from '@/entities/cabinet'
import {
  FileCard,
  useChatMe,
  useDeleteMessage,
  usePendingUploads,
  previewOf,
  selectionText,
  copyImageToClipboard,
  type ChatMessage,
  type ForwardSource,
  MediaAlbum,
  MediaViewer,
  ObservedAttachmentScope,
  flattenHistory,
  useBackToChatList,
  useObservedHistory,
  useObservedMembers,
  useObservedMedia,
  useObservedRoom,
  useObservedSearch,
  useObservedTasks,
  useObservedReaders,
  type AttachmentView,
} from '@/entities/chat'
import { Transcript, type TranscriptHandle } from './transcript'
import type { BubbleContext, MessageActions } from './message-bubble'
import { TaskCard } from './task-card'
import { useNameLabels } from '@/entities/config-option'

const MAX_PAGES_TO_REVEAL = 20
const SEARCH_DEBOUNCE_MS = 300

export function ObservedThread({ userId, roomId }: { userId: number; roomId: number }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const copyText = useCopyText()
  const { toast } = useToast()
  const me = useChatMe()
  const allCabinets = useCabinets()
  const uploads = usePendingUploads()
  const remove = useDeleteMessage(0, roomId)
  const [composerContext, setComposerContext] = useState<ComposerContext | null>(null)
  const [selection, setSelection] = useState<MessageSelection | null>(null)
  const [forwarding, setForwarding] = useState<ForwardSource | null>(null)
  const [deleting, setDeleting] = useState<ChatMessage | null>(null)
  const back = useBackToChatList()
  const room = useObservedRoom(userId, roomId, true)
  const history = useObservedHistory(userId, roomId, room.isSuccess)
  const transcript = useRef<TranscriptHandle>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [jumpTo, setJumpTo] = useState<{ seq: number } | null>(null)
  const [jumpError, setJumpError] = useState<string | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [readersOf, setReadersOf] = useState<number | null>(null)
  const [viewer, setViewer] = useState<{
    items: AttachmentView[]
    index: number
    caption: string
  } | null>(null)
  const search = useObservedSearch(userId, roomId, debouncedQuery, room.isSuccess && searchOpen)
  const readers = useObservedReaders(userId, roomId, readersOf, room.isSuccess)
  const messages = useMemo(() => flattenHistory(history.data), [history.data])
  const fetchOlder = useRef(history.fetchNextPage)
  useEffect(() => {
    fetchOlder.current = history.fetchNextPage
  })
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (!jumpTo) return
    let cancelled = false
    void (async () => {
      try {
        for (let page = 0; page < MAX_PAGES_TO_REVEAL && !cancelled; page++) {
          if (transcript.current?.reveal(jumpTo.seq)) break
          const result = await fetchOlder.current()
          if (cancelled) return
          if (!result.hasNextPage) {
            transcript.current?.reveal(jumpTo.seq)
            break
          }
        }
        if (!cancelled) setJumpTo(null)
      } catch (error) {
        if (!cancelled) {
          setJumpError(error instanceof Error ? error.message : String(error))
          setJumpTo(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [jumpTo])
  const cabinets = useMemo(
    () =>
      new Map([
        ...(allCabinets.data ?? []).map((c) => [c.id, c] as const),
        ...(room.data
          ? [
              [room.data.first.id, room.data.first] as const,
              [room.data.second.id, room.data.second] as const,
            ]
          : []),
      ]),
    [allCabinets.data, room.data],
  )
  const actions = useMemo<MessageActions>(
    () => ({
      onReply: (message) =>
        setComposerContext({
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
        void copyImageToClipboard(
          apiUrl(`/chat/observed-rooms/${roomId}/attachments/${attachment.id}/original`),
        ).then(
          () => toast({ title: t('chat.photoCopied') }),
          (error: unknown) =>
            toast({
              variant: 'destructive',
              title: t('chat.photoCopyFailed'),
              description: error instanceof Error ? error.message : String(error),
            }),
        )
      },
      onStartSelection: (message) => setSelection(new Map([[message.id, null]])),
      onSelectMessages: setSelection,
      onToggleAttachment: (message, attachment) =>
        setSelection((current) => toggleAttachment(current, message, attachment.id)),
      onToggleSelected: (message) =>
        setSelection((current) => (current === null ? current : toggleMessage(current, message))),
      onEdit: (message) =>
        setComposerContext({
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
      onJumpTo: (seq) => {
        setJumpError(null)
        setJumpTo({ seq })
      },
      onOpenMedia: (message, index) =>
        setViewer({
          items: message.attachments.filter((a) => a.kind !== 'file'),
          index,
          caption: message.body,
        }),
    }),
    [t, remove, roomId, toast],
  )
  const context: BubbleContext = {
    readOnly: !room.data?.canWrite,
    inherited: true,
    selfId: userId,
    myCabinetId: me.data?.cabinet?.id ?? 0,
    peerReadSeq: 0,
    cabinets,
    readersOf,
    selection,
    actions,
  }
  const selectedMessages = useMemo(
    () => (selection ? messages.filter((m) => selection.has(m.id) && canSelect(m)) : []),
    [messages, selection],
  )
  const addUploads = uploads.add
  const editing = composerContext?.mode === 'edit'
  const canWrite = room.data?.canWrite === true
  useEffect(() => {
    if (!canWrite || editing || selection !== null) return
    const paste = (event: ClipboardEvent) => {
      const target = event.target
      if (
        event.defaultPrevented ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      )
        return
      const files = [...(event.clipboardData?.files ?? [])]
      if (files.length) {
        event.preventDefault()
        addUploads(files)
      }
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [addUploads, editing, selection, canWrite])
  const selecting = selection !== null
  useEffect(() => {
    if (!selecting) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setSelection(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [selecting])
  const dropFiles = (event: DragEvent) => {
    if (!canWrite || editing || selection !== null || !event.dataTransfer.types.includes('Files'))
      return
    event.preventDefault()
    uploads.add([...event.dataTransfer.files])
  }
  if (room.isError || history.isError)
    return (
      <p role="alert" className="p-4 text-destructive">
        {room.error?.message ?? history.error?.message}
      </p>
    )
  if (!room.data || history.isPending)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    )
  const title = `${cabinetLabel(t, room.data.first)} ↔ ${cabinetLabel(t, room.data.second)}`
  return (
    <ObservedAttachmentScope.Provider value={roomId}>
      <section
        className="flex min-h-0 flex-1 flex-col"
        aria-label={title}
        onDrop={dropFiles}
        onDragOver={(event) => {
          if (canWrite && !editing && !selecting && event.dataTransfer.types.includes('Files'))
            event.preventDefault()
        }}
      >
        <header className="flex items-center gap-2 border-b px-3 py-2">
          <Button variant="ghost" size="icon" onClick={back} aria-label={t('chat.backToList')}>
            <ChevronLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold">{title}</h2>
            <p className="text-xs text-muted-foreground">
              {t(canWrite ? 'chat.observed.writable' : 'chat.observed.readOnly')}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSearchOpen(!searchOpen)}
            aria-label={t('chat.search.open')}
          >
            <Search />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setInfoOpen(!infoOpen)}
            aria-label={t('chat.info.title')}
          >
            <Info />
          </Button>
        </header>
        {searchOpen && (
          <div className="max-h-60 shrink-0 overflow-auto border-b p-3">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('chat.search.placeholder')}
              aria-label={t('chat.search.placeholder')}
            />
            {search.isFetching && <Loader2 className="size-4 animate-spin" />}
            {search.error && <p role="alert">{search.error.message}</p>}
            {search.data?.map((m) => (
              <button
                key={m.id}
                className="block w-full truncate p-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  setSearchOpen(false)
                  setJumpError(null)
                  setJumpTo({ seq: m.seq })
                }}
              >
                {m.author?.name}: {m.body}
              </button>
            ))}
            {search.isSuccess && !search.data.length && (
              <p className="p-2 text-sm text-muted-foreground">{t('chat.search.nothing')}</p>
            )}
          </div>
        )}
        {infoOpen && <ObservedInfo userId={userId} roomId={roomId} />}
        {jumpError && (
          <p role="alert" className="px-3 text-sm text-destructive">
            {jumpError}
          </p>
        )}
        {readersOf !== null && (
          <div className="max-h-32 overflow-auto border-b p-3 text-sm">
            <Button variant="ghost" size="sm" onClick={() => setReadersOf(null)}>
              {t('common.close')}
            </Button>
            {readers.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : readers.isError ? (
              <p role="alert">{readers.error.message}</p>
            ) : readers.data.length ? (
              readers.data.map((reader) => <p key={reader.userId}>{reader.name}</p>)
            ) : (
              <p>{t('chat.nobodyRead')}</p>
            )}
          </div>
        )}
        <Transcript
          ref={transcript}
          messages={messages}
          context={context}
          firstUnreadSeq={null}
          hasOlder={history.hasNextPage}
          loadingOlder={history.isFetchingNextPage}
          onLoadOlder={() => {
            void history.fetchNextPage()
          }}
          onVisibleSeqChange={() => {}}
        />
        {canWrite && (
          <div className="relative shrink-0">
            <div inert={selecting} className={selecting ? 'invisible' : undefined}>
              <MessageComposer
                peer={0}
                roomId={roomId}
                observedRoomId={roomId}
                uploads={uploads}
                context={composerContext}
                onCancelContext={() => setComposerContext(null)}
                onSent={() => transcript.current?.scrollToEnd()}
              />
            </div>
            {selection !== null && (
              <SelectionBar
                count={selectedCount(selection, selectedMessages)}
                onCopy={() => {
                  copyText(
                    selectionText(selectedParts(selection, selectedMessages), t, locale, cabinets),
                    t('chat.selection.copied', { count: selectedMessages.length }),
                  )
                  setSelection(null)
                }}
                onForward={() => setForwarding(forwardSource(selection, selectedMessages))}
                onCancel={() => setSelection(null)}
              />
            )}
          </div>
        )}
        <ForwardDialog
          source={forwarding}
          sourceRoomId={roomId}
          onClose={() => setForwarding(null)}
          onForwarded={() => setSelection(null)}
        />
        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(open) => {
            if (!open) setDeleting(null)
          }}
          title={t('chat.deleteTitle')}
          description={t('chat.deleteHint')}
          actionLabel={t('common.delete')}
          pending={remove.isPending}
          error={remove.error?.message ?? null}
          onConfirm={() => {
            if (deleting)
              remove.mutate(deleting.id, {
                onSuccess: () => {
                  if (composerContext?.messageId === deleting.id) setComposerContext(null)
                  setDeleting(null)
                },
              })
          }}
        />
        {viewer && (
          <MediaViewer
            items={viewer.items}
            index={viewer.index}
            caption={viewer.caption}
            onIndexChange={(index) => setViewer({ ...viewer, index })}
            onClose={() => setViewer(null)}
          />
        )}
      </section>
    </ObservedAttachmentScope.Provider>
  )
}

function ObservedInfo({ userId, roomId }: { userId: number; roomId: number }) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const [tab, setTab] = useState<'members' | 'media' | 'files' | 'tasks'>('members')
  const members = useObservedMembers(userId, roomId, tab === 'members')
  const media = useObservedMedia(
    userId,
    roomId,
    tab === 'files' ? 'files' : 'media',
    tab === 'media' || tab === 'files',
  )
  const tasks = useObservedTasks(userId, roomId, tab === 'tasks')
  const [viewer, setViewer] = useState<{ items: AttachmentView[]; index: number } | null>(null)
  const current = tab === 'members' ? members : tab === 'tasks' ? tasks : media
  const attachments = [
    ...new Map(
      media.data?.pages.flatMap((p) =>
        p.items.map((i) => [i.attachment.id, i.attachment] as const),
      ),
    ).values(),
  ]
  return (
    <div className="max-h-80 shrink-0 overflow-auto border-b p-3">
      <div className="mb-3 flex flex-wrap gap-1">
        {(['members', 'media', 'files', 'tasks'] as const).map((key) => (
          <Button
            key={key}
            variant={tab === key ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {t(`chat.info.${key}`)}
          </Button>
        ))}
      </div>
      {current.isLoading && <Loader2 className="size-4 animate-spin" />}
      {current.error && <p role="alert">{current.error.message}</p>}
      {tab === 'members' &&
        members.data &&
        [members.data.first, members.data.second].map((side) => (
          <div key={side.cabinet.id} className="mb-3 text-sm">
            <h3 className="font-medium">{cabinetLabel(t, side.cabinet)}</h3>
            {side.members.length === 0 && (
              <p className="text-muted-foreground">{t('chat.info.nobodySeated')}</p>
            )}
            {side.members.map((m) => (
              <p key={m.accountId}>
                {m.name}
                {m.position ? ` · ${names.position(m.position)}` : ''}
              </p>
            ))}
          </div>
        ))}
      {tab === 'tasks' &&
        tasks.data?.pages
          .flatMap((p) => p.items)
          .map((item) => (
            <TaskCard key={item.task.id} card={item.task} mine={false} viewerId={userId} />
          ))}
      {tab === 'files' &&
        attachments.map((a) => <FileCard key={a.id} attachment={a} mine={false} />)}
      {current.isSuccess &&
        !current.error &&
        tab !== 'members' &&
        (tab === 'tasks'
          ? tasks.data?.pages.every((p) => p.items.length === 0)
          : attachments.length === 0) && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {t(
              tab === 'tasks'
                ? 'chat.info.noTasks'
                : tab === 'files'
                  ? 'chat.info.noFiles'
                  : 'chat.info.noMedia',
            )}
          </p>
        )}
      {tab === 'media' && (
        <MediaAlbum
          attachments={attachments}
          onOpen={(index) => setViewer({ items: attachments, index })}
        />
      )}
      {(tab === 'media' || tab === 'files') && media.hasNextPage && (
        <Button disabled={media.isFetchingNextPage} onClick={() => void media.fetchNextPage()}>
          {t('chat.info.loadMore')}
        </Button>
      )}
      {tab === 'tasks' && tasks.hasNextPage && (
        <Button disabled={tasks.isFetchingNextPage} onClick={() => void tasks.fetchNextPage()}>
          {t('chat.info.loadMore')}
        </Button>
      )}
      {viewer && (
        <MediaViewer
          items={viewer.items}
          index={viewer.index}
          onIndexChange={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  )
}
