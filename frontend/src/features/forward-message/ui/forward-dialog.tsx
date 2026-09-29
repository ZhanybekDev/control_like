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
import {
  chatPath,
  useForwardMessage,
  useRooms,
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
}: {
  source: ForwardSource | null
  onClose: () => void
  /** После успешной пересылки — например, выйти из выбора сообщений. */
  onForwarded?: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const rooms = useRooms(source !== null)
  const forward = useForwardMessage()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<number[]>([])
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

  const toggle = (id: number) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  const submit = () => {
    if (source === null || picked.length === 0) return
    const text = comment.trim()
    const single =
      picked.length === 1 ? rooms.data?.find((room) => room.peer.id === picked[0])?.peer : undefined
    forward.mutate(
      { ...source, peerCabinetIds: picked, ...(text ? { comment: text } : {}) },
      {
        onSuccess: ({ forwarded }) => {
          toast({ title: t('chat.forwardDone', { count: forwarded }) })
          onForwarded?.()
          onClose()
          if (single) navigate(chatPath(single.number))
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
            const selected = picked.includes(peer.id)
            return (
              <li key={peer.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggle(peer.id)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted"
                >
                  <CheckMark checked={selected} shape="square" />
                  <span className="truncate font-medium">
                    {cabinetLabel(t, peer)}
                  </span>
                </button>
              </li>
            )
          })}
          {peers.length === 0 ? (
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
