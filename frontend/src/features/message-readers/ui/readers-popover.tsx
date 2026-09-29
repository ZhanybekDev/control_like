import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui'
import type { CabinetRef } from '@/entities/chat'
import { ReadersList } from './readers-list'

/** «Кто прочитал» выпадашкой у галочек. Спрашивает сервер только открытая. */
export function ReadersPopover({
  messageId,
  cabinets,
  open,
  onOpenChange,
  align,
  children,
}: {
  messageId: number
  cabinets: Map<number, CabinetRef>
  open: boolean
  onOpenChange: (open: boolean) => void
  align: 'start' | 'end'
  /** Галочки под сообщением — к ним и крепится выпадашка. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="top"
        align={align}
        hideWhenDetached
        className="w-80 max-w-[calc(100vw-2rem)] p-0"
      >
        <p className="border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
          {t('chat.readersTitle')}
        </p>
        {open ? <ReadersList messageId={messageId} cabinets={cabinets} /> : null}
      </PopoverContent>
    </Popover>
  )
}
