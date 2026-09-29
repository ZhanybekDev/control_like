import { useTranslation } from 'react-i18next'
import { NavLink, useLocation, useParams } from 'react-router-dom'
import { Check, CheckCheck, DoorOpen, Loader2 } from 'lucide-react'
import { cn, nameColor } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { cabinetLabel } from '@/entities/cabinet'
import {
  chatPath,
  threadEntryState,
  previewOf,
  shortWhen,
  useRooms,
  useTypingStore,
  type RoomSummary,
} from '@/entities/chat'

const UNREAD_CAP = 99

/**
 * Треды моего кабинета: только те, где есть переписка, и открытый сейчас —
 * сотня пустых кабинетов заслонила бы живые разговоры. Любой кабинет
 * находится поиском в кнопке «Новый чат».
 */
export function RoomList({ myCabinetId }: { myCabinetId: number }) {
  const { t } = useTranslation()
  const rooms = useRooms(true)
  const { cabinet: openNumber } = useParams<{ cabinet: string }>()

  const all = rooms.data ?? []
  const visible = all.filter(
    (room) => room.lastMessage !== null || room.peer.number === openNumber,
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {rooms.isLoading ? (
        <div className="flex justify-center py-6">
          <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : rooms.isError ? (
        <p className="p-4 text-sm text-destructive">{rooms.error.message}</p>
      ) : visible.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          {all.length === 0 ? t('chat.noCabinets') : t('chat.noThreadsYet')}
        </p>
      ) : (
        <nav aria-label={t('chat.threads')} className="min-h-0 flex-1 overflow-y-auto">
          {visible.map((room) => (
            <RoomListItem key={room.peer.id} room={room} myCabinetId={myCabinetId} />
          ))}
        </nav>
      )}
    </div>
  )
}

function RoomListItem({ room, myCabinetId }: { room: RoomSummary; myCabinetId: number }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const locale = useIntlLocale()
  const typing = useTypingStore((state) =>
    room.roomId === null ? false : Object.keys(state.byRoom[room.roomId] ?? {}).length > 0,
  )
  const last = room.lastMessage
  const mine = last !== null && last.authorCabinetId === myCabinetId && last.kind !== 'system'
  const read = mine && room.peerReadSeq >= last.seq

  return (
    <NavLink
      to={chatPath(room.peer.number)}
      state={threadEntryState(pathname)}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 border-b border-border/60 px-3 py-3 transition-colors',
          isActive ? 'bg-accent' : 'hover:bg-muted',
        )
      }
    >
      <span
        className={cn(
          'flex size-11 shrink-0 flex-col items-center justify-center rounded-xl',
          nameColor(room.peer.id).tile,
        )}
      >
        <DoorOpen aria-hidden className="size-4" />
        <span className="text-xs leading-none font-semibold">{room.peer.number}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium">
            {cabinetLabel(t, room.peer)}
          </span>
          {last ? (
            <time dateTime={last.createdAt} className="shrink-0 text-xs text-muted-foreground">
              {shortWhen(last.createdAt, locale)}
            </time>
          ) : null}
        </span>
        <span className="flex items-center gap-1">
          {typing ? (
            <span className="min-w-0 flex-1 truncate text-sm text-primary">{t('chat.typing.short')}</span>
          ) : (
            <>
              {mine ? (
                read ? (
                  <CheckCheck aria-label={t('chat.readBy')} className="size-3.5 shrink-0 text-primary" />
                ) : (
                  <Check aria-label={t('chat.sent')} className="size-3.5 shrink-0 text-muted-foreground" />
                )
              ) : null}
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                {last
                  ? `${last.author && last.kind !== 'system' ? `${last.author.name.split(' ')[0]}: ` : ''}${previewOf(last, t)}`
                  : t('chat.noMessagesYet')}
              </span>
            </>
          )}
          {room.unread > 0 ? (
            <span className="ml-1 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">
              {room.unread > UNREAD_CAP ? `${UNREAD_CAP}+` : room.unread}
            </span>
          ) : null}
        </span>
      </span>
    </NavLink>
  )
}
