import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { DoorClosed, Loader2, MessagesSquare } from 'lucide-react'
import { cn } from '@/shared/lib'
import { cabinetLabel } from '@/entities/cabinet'
import { useChatMe, useChatSurface, useRooms, type ChatMe } from '@/entities/chat'
import { NewChatButton, RoomList } from '@/widgets/chat-room-list'
import { ChatThread } from '@/widgets/chat-thread'

/**
 * Чаты кабинетов. На широком экране — список и тред рядом; на телефоне —
 * два отдельных экрана, переключаемых адресом (`/chats` и `/chats/:cabinet`),
 * чтобы кнопка «назад» телефона работала как ожидают. В адресе — номер
 * кабинета, как его называют люди: `/chats/1` — переписка с кабинетом № 1.
 */
export function ChatsPage() {
  const { t } = useTranslation()
  const { cabinet: cabinetNumber = null } = useParams<{ cabinet: string }>()
  const me = useChatMe()

  const surface = useChatSurface()
  // На сайте страница занимает всю высоту под шапкой: отступы общего
  // контейнера здесь отменяются, у чата свои. В Telegram шапки нет — весь экран.
  const frame =
    surface === 'telegram'
      ? 'flex h-dvh'
      : '-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] sm:-mx-6'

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
          cabinetNumber !== null && 'hidden md:flex',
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
      </aside>
      <div
        className={cn('min-w-0 flex-1 flex-col', cabinetNumber === null ? 'hidden md:flex' : 'flex')}
      >
        {cabinetNumber === null ? (
          <ThreadPlaceholder text={t('chat.pickThread')} />
        ) : (
          <ThreadByNumber number={cabinetNumber} me={me.data} />
        )}
      </div>
    </div>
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
