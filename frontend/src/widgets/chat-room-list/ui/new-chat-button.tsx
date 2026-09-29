import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { DoorOpen, Loader2, SquarePen } from 'lucide-react'
import { cn, nameColor } from '@/shared/lib'
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui'
import { cabinetLabel, searchCabinets } from '@/entities/cabinet'
import { chatPath, threadEntryState, useRooms } from '@/entities/chat'

/**
 * «Новый чат»: выбор кабинета из всех, а не только из тех, с кем уже есть
 * переписка. Тред заводится сервером при первом обращении, поэтому выбор —
 * это просто переход по адресу кабинета.
 */
export function NewChatButton() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rooms = useRooms(open)

  const cabinets = searchCabinets(
    (rooms.data ?? []).map((room) => room.peer),
    query,
  )

  const pick = (number: string) => {
    setOpen(false)
    navigate(chatPath(number), { state: threadEntryState(location.pathname) })
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('chat.newChat')}>
          <SquarePen />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <div className="border-b border-border p-2">
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('chat.findCabinet')}
            aria-label={t('chat.findCabinet')}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && cabinets.length === 1) {
                event.preventDefault()
                pick(cabinets[0].number)
              }
            }}
          />
        </div>
        {rooms.isLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
          </div>
        ) : rooms.isError ? (
          <p className="p-3 text-sm text-destructive">{rooms.error.message}</p>
        ) : cabinets.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">
            {query.trim() ? t('cabinets.nothingFound') : t('chat.noCabinets')}
          </p>
        ) : (
          <ul aria-label={t('chat.newChat')} className="max-h-72 overflow-y-auto p-1">
            {cabinets.map((peer) => (
              <li key={peer.id}>
                <button
                  type="button"
                  onClick={() => pick(peer.number)}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <DoorOpen
                    aria-hidden
                    className={cn('size-4 shrink-0', nameColor(peer.id).text)}
                  />
                  <span className="truncate">
                    {cabinetLabel(t, peer)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
