import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, TriangleAlert } from 'lucide-react'
import { cn } from '@/shared/lib'
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  useToast,
} from '@/shared/ui'
import { useForwardMessage, useRooms } from '@/entities/chat'

/**
 * Пересылка в треды своего кабинета: можно отметить сразу несколько кабинетов
 * — распоряжение «всем отделам» пересылается одним действием.
 */
export function ForwardDialog({
  messageId,
  onClose,
}: {
  messageId: number | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const rooms = useRooms(messageId !== null)
  const forward = useForwardMessage()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [openedFor, setOpenedFor] = useState<number | null>(null)

  if (messageId !== openedFor) {
    setOpenedFor(messageId)
    setQuery('')
    setPicked([])
    forward.reset()
  }

  const needle = query.trim().toLowerCase()
  const peers = (rooms.data ?? [])
    .map((room) => room.peer)
    .filter(
      (peer) =>
        !needle ||
        peer.number.toLowerCase().includes(needle) ||
        peer.name.toLowerCase().includes(needle),
    )

  const toggle = (id: number) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  const submit = () => {
    if (messageId === null || picked.length === 0) return
    forward.mutate(
      { id: messageId, peerCabinetIds: picked },
      {
        onSuccess: ({ forwarded }) => {
          toast({ title: t('chat.forwardDone', { count: forwarded }) })
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open={messageId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="space-y-3">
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
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded border',
                      selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                    )}
                  >
                    {selected ? <Check aria-hidden className="size-3.5" /> : null}
                  </span>
                  <span className="truncate font-medium">
                    {t('cabinets.label', { number: peer.number, name: peer.name })}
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
