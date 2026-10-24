import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { DoorClosed, Loader2, MessagesSquare } from 'lucide-react'
import { cn } from '@/shared/lib'
import { useObservedAccessState } from '@/shared/config'
import { Button } from '@/shared/ui'
import { cabinetLabel } from '@/entities/cabinet'
import { useChatMe, useChatSurface, useRooms, useObservedRooms, type ChatMe } from '@/entities/chat'
import { NewChatButton, RoomList } from '@/widgets/chat-room-list'
import { ChatThread, ObservedThread } from '@/widgets/chat-thread'

/**
 * Чаты кабинетов. На широком экране — список и тред рядом; на телефоне —
 * два отдельных экрана, переключаемых адресом (`/chats` и `/chats/:cabinet`),
 * чтобы кнопка «назад» телефона работала как ожидают. В адресе — номер
 * кабинета, как его называют люди: `/chats/1` — переписка с кабинетом № 1.
 */
export function ChatsPage() {
  const { t } = useTranslation()
  const { cabinet: cabinetNumber = null, observedRoomId } = useParams<{
    cabinet: string
    observedRoomId: string
  }>()
  const me = useChatMe()
  const observation = useObservedAccessState()
  const selected = cabinetNumber !== null || observedRoomId !== undefined

  const surface = useChatSurface()
  // На сайте страница занимает всю высоту под шапкой: отступы общего
  // контейнера здесь отменяются, у чата свои. В Telegram шапки нет — весь экран.
  const frame =
    surface === 'telegram' ? 'flex h-dvh' : '-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] sm:-mx-6'

  if (me.isLoading) {
    return (
      <div className={cn(frame, 'items-center justify-center')}>
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (me.isError) {
    return <p className="text-sm text-destructive">{me.error.message}</p>
  }
  if (!me.data?.cabinet) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
        <DoorClosed aria-hidden className="size-10 text-muted-foreground" strokeWidth={1.5} />
        <h1 className="text-lg font-semibold">{t('chat.noCabinetTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('chat.noCabinetHint')}</p>
      </div>
    )
  }

  return (
    <div className={frame}>
      <aside
        className={cn(
          'flex w-full flex-col border-r border-border/70 md:w-80 md:shrink-0',
          selected && 'hidden md:flex',
        )}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border/70 py-3 pr-2 pl-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold">{t('nav.chats')}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {cabinetLabel(t, me.data.cabinet)}
            </p>
          </div>
          <NewChatButton />
        </div>
        <RoomList myCabinetId={me.data.cabinet.id} />
        {me.data.observationEnabled && observation.ready && (
          <ObservedRoomList key={observation.revision} userId={me.data.userId} />
        )}
      </aside>
      <div className={cn('min-w-0 flex-1 flex-col', !selected ? 'hidden md:flex' : 'flex')}>
        {observedRoomId !== undefined ? (
          me.data.observationEnabled &&
          observation.ready &&
          !observation.deniedRooms.has(Number(observedRoomId)) &&
          /^[1-9]\d*$/.test(observedRoomId) ? (
            <ObservedThread
              key={`${me.data.userId}:${observation.revision}:${observedRoomId}`}
              userId={me.data.userId}
              roomId={Number(observedRoomId)}
            />
          ) : (
            <ThreadPlaceholder text={t('chat.observed.unavailable')} />
          )
        ) : cabinetNumber === null ? (
          <ThreadPlaceholder text={t('chat.pickThread')} />
        ) : (
          <ThreadByNumber number={cabinetNumber} me={me.data} />
        )}
      </div>
    </div>
  )
}

function ObservedRoomList({ userId }: { userId: number }) {
  const { t } = useTranslation()
  const rooms = useObservedRooms(userId, true)
  const distinct = new Map(
    rooms.data?.pages.flatMap((p) => p.rooms).map((room) => [room.roomId, room]),
  )
  if (rooms.isSuccess && distinct.size === 0) return null
  return (
    <section
      className="max-h-[45%] shrink-0 overflow-y-auto border-t px-2 py-3"
      aria-label={t('chat.observed.title')}
    >
      <h2 className="px-2 pb-2 text-sm font-semibold">{t('chat.observed.title')}</h2>
      {rooms.isLoading && <Loader2 className="mx-auto size-4 animate-spin" />}
      {rooms.isError && (
        <p role="alert" className="px-2 text-sm text-destructive">
          {rooms.error.message}
        </p>
      )}
      {Array.from(distinct.values()).map((room) => (
        <Link
          key={room.roomId}
          to={`/chats/observed/${room.roomId}`}
          className="block rounded-md px-2 py-2 text-sm hover:bg-muted"
        >
          <span className="block truncate">
            {cabinetLabel(t, room.first)} ↔ {cabinetLabel(t, room.second)}
          </span>
          <span className="text-xs text-muted-foreground">{t('chat.observed.writable')}</span>
        </Link>
      ))}
      {rooms.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          disabled={rooms.isFetchingNextPage}
          onClick={() => void rooms.fetchNextPage()}
        >
          {t('chat.info.loadMore')}
        </Button>
      )}
    </section>
  )
}

/** Тред по номеру кабинета из адреса; id для API берётся из списка тредов. */
function ThreadByNumber({ number, me }: { number: string; me: ChatMe }) {
  const { t } = useTranslation()
  const rooms = useRooms(true)

  if (rooms.isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (rooms.isError) {
    return <p className="p-4 text-sm text-destructive">{rooms.error.message}</p>
  }
  const peer = rooms.data?.find((room) => room.peer.number === number)?.peer
  if (peer) {
    return <ChatThread key={peer.id} peer={peer.id} />
  }
  return (
    <ThreadPlaceholder
      text={
        me.cabinet?.number === number
          ? t('chat.ownCabinetThread')
          : t('chat.cabinetNotFound', { number })
      }
    />
  )
}

function ThreadPlaceholder({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
      <MessagesSquare aria-hidden className="size-10" strokeWidth={1.5} />
      <p className="text-sm">{text}</p>
    </div>
  )
}
