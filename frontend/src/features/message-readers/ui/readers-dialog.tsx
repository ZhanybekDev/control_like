import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { APP_TIME_ZONE } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui'
import { PersonAvatar, useReaders, type CabinetRef } from '@/entities/chat'

/** Кто и когда прочитал сообщение — из обоих кабинетов, кроме автора. */
export function ReadersDialog({
  messageId,
  cabinets,
  onClose,
}: {
  messageId: number | null
  cabinets: Map<number, CabinetRef>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const readers = useReaders(messageId)

  return (
    <Dialog open={messageId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="space-y-3">
        <DialogHeader>
          <DialogTitle>{t('chat.readersTitle')}</DialogTitle>
        </DialogHeader>
        {readers.isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : readers.isError ? (
          <p className="text-sm text-destructive">{readers.error.message}</p>
        ) : readers.data?.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t('chat.nobodyRead')}</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {readers.data?.map((reader) => {
              const cabinet = reader.cabinetId === null ? undefined : cabinets.get(reader.cabinetId)
              return (
                <li key={reader.userId} className="flex items-center gap-3 py-2">
                  <PersonAvatar person={reader} className="size-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{reader.name}</span>
                    {cabinet ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {t('cabinets.label', { number: cabinet.number, name: cabinet.name })}
                      </span>
                    ) : null}
                  </span>
                  <time dateTime={reader.readAt} className="shrink-0 text-xs text-muted-foreground">
                    {new Date(reader.readAt).toLocaleString(locale, {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: APP_TIME_ZONE,
                    })}
                  </time>
                </li>
              )
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
