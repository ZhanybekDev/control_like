import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import {
  Button,
  CheckMark,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  useToast,
} from '@/shared/ui'
import { cabinetLabel, searchCabinets } from '@/entities/cabinet'
import { useObservedAccessState } from '@/shared/config'
import {
  chatPath,
  useForwardMessage,
  useRooms,
  useChatMe,
  useObservedRooms,
  type ForwardSource,
} from '@/entities/chat'

// Предел текста сообщения на сервере — комментарий такое же сообщение.
const MAX_COMMENT_CHARS = 4000

/**
 * Пересылка в треды своего кабинета: можно отметить сразу несколько кабинетов
 * — распоряжение «всем отделам» пересылается одним действием. Комментарий
 * приходит отдельным сообщением сразу под пересланным. Если кабинет один,
 * после пересылки открывается его тред.
 */
export function ForwardDialog({
  source,
  onClose,
  onForwarded,
  sourceRoomId,
}: {
  sourceRoomId?: number
  source: ForwardSource | null
  onClose: () => void
  /** После успешной пересылки — например, выйти из выбора сообщений. */
  onForwarded?: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const rooms = useRooms(source !== null)
  const me = useChatMe()
  const access = useObservedAccessState()
  const inherited = useObservedRooms(
    me.data?.userId ?? 0,
    source !== null && me.data?.observationEnabled === true && access.ready,
  )
  const forward = useForwardMessage(sourceRoomId)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [openedFor, setOpenedFor] = useState<ForwardSource | null>(null)
  const commentField = useRef<HTMLTextAreaElement>(null)

  if (source !== openedFor) {
    setOpenedFor(source)
    setQuery('')
    setPicked([])
    setComment('')
    forward.reset()
  }

  const peers = searchCabinets(
    (rooms.data ?? []).map((room) => room.peer),
    query,
  )

  const inheritedRooms = [
    ...new Map(inherited.data?.pages.flatMap((p) => p.rooms).map((r) => [r.roomId, r])).values(),
  ]
    .map((room) => ({
      room,
      label: `${cabinetLabel(t, room.first)} ↔ ${cabinetLabel(t, room.second)}`,
    }))
    .filter((item) => item.label.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
  const toggle = (id: string) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  const submit = () => {
    if (source === null || picked.length === 0) return
    const text = comment.trim()
    const peersPicked = picked
      .filter((key) => key.startsWith('peer:'))
      .map((key) => Number(key.slice(5)))
    const inheritedPicked = picked
      .filter((key) => key.startsWith('room:'))
      .map((key) => Number(key.slice(5)))
    const single =
      picked.length === 1
        ? rooms.data?.find((room) => room.peer.id === peersPicked[0])?.peer
        : undefined
    const singleInherited = picked.length === 1 ? inheritedPicked[0] : undefined
    forward.mutate(
      {
        ...source,
        peerCabinetIds: peersPicked,
        ...(inheritedPicked.length ? { observedRoomIds: inheritedPicked } : {}),
        ...(text ? { comment: text } : {}),
      },
      {
        onSuccess: ({ forwarded }) => {
          toast({ title: t('chat.forwardDone', { count: forwarded }) })
          onForwarded?.()
          onClose()
          if (single) navigate(chatPath(single.number))
          if (singleInherited !== undefined) navigate(`/chats/observed/${singleInherited}`)
        },
      },
    )
  }

  return (
    <Dialog open={source !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="space-y-3"
        // Курсор — сразу в сообщение к пересылке, а не в поиск: кабинет чаще
        // отмечают щелчком, а слово к пересылке — печатают.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          commentField.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('chat.forwardTitle')}</DialogTitle>
        </DialogHeader>
        <Input
          aria-label={t('chat.findCabinet')}
          placeholder={t('chat.findCabinet')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="max-h-72 divide-y divide-border overflow-y-auto">
          {peers.map((peer) => {
            const selected = picked.includes(`peer:${peer.id}`)
            return (
              <li key={peer.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggle(`peer:${peer.id}`)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted"
                >
                  <CheckMark checked={selected} shape="square" />
                  <span className="truncate font-medium">{cabinetLabel(t, peer)}</span>
                </button>
              </li>
            )
          })}
          {inheritedRooms.map(({ room, label }) => (
            <li key={`room:${room.roomId}`}>
              <button
                type="button"
                role="checkbox"
                aria-checked={picked.includes(`room:${room.roomId}`)}
                onClick={() => toggle(`room:${room.roomId}`)}
                className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
              >
                <CheckMark checked={picked.includes(`room:${room.roomId}`)} shape="square" />
                <span className="truncate font-medium">{label}</span>
              </button>
            </li>
          ))}
          {inherited.hasNextPage && (
            <li>
              <Button
                variant="ghost"
                disabled={inherited.isFetchingNextPage}
                onClick={() => void inherited.fetchNextPage()}
              >
                {t('chat.info.loadMore')}
              </Button>
            </li>
          )}
          {peers.length === 0 && inheritedRooms.length === 0 ? (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t('cabinets.nothingFound')}
            </li>
          ) : null}
        </ul>
        <Textarea
          ref={commentField}
          aria-label={t('chat.forwardComment')}
          placeholder={t('chat.forwardCommentPlaceholder')}
          value={comment}
          maxLength={MAX_COMMENT_CHARS}
          rows={2}
          onChange={(event) => setComment(event.target.value)}
          className="field-sizing-content max-h-32 min-h-10 resize-none"
        />
        {(rooms.error || inherited.error) && (
          <p role="alert" className="text-sm text-destructive">
            {rooms.error?.message ?? inherited.error?.message}
          </p>
        )}
        {forward.isError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {forward.error.message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit} disabled={picked.length === 0 || forward.isPending}>
            {t('chat.forwardSubmit', { count: picked.length })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
