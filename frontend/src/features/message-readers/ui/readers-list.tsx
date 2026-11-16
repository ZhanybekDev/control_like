import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { useIntlLocale } from '@/shared/i18n'
import { cabinetLabel } from '@/entities/cabinet'
import {
  exactWhen,
  PersonAvatar,
  useReaders,
  whenLabel,
  type CabinetRef,
} from '@/entities/chat'

/**
 * Кто и когда прочитал сообщение — из обоих кабинетов, кроме автора. Один
 * список на выпадашку у галочек и подменю «Кто прочитал»: запрос общий, второй
 * раз сервер не спрашивается.
 */
export function ReadersList({
  messageId,
  cabinets,
}: {
  messageId: number
  cabinets: Map<number, CabinetRef>
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const readers = useReaders(messageId)

  if (readers.isLoading) {
    return (
      <div className="flex justify-center py-4">
        <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (readers.isError) {
    return (
      <p role="alert" className="px-3 py-3 text-sm text-destructive">
        {readers.error.message}
      </p>
    )
  }
  if (!readers.data || readers.data.length === 0) {
    return <p className="px-3 py-3 text-sm text-muted-foreground">{t('chat.nobodyRead')}</p>
  }
  return (
    <ul className="max-h-64 overflow-y-auto py-1">
      {readers.data.map((reader) => {
        const cabinet = reader.cabinetId === null ? undefined : cabinets.get(reader.cabinetId)
        return (
          <li key={reader.userId} className="flex items-center gap-2.5 px-3 py-1.5">
            <PersonAvatar person={reader} className="size-7 text-[11px]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{reader.name}</span>
              {cabinet ? (
                <span className="block truncate text-xs text-muted-foreground">
                  {cabinetLabel(t, cabinet)}
                </span>
              ) : null}
            </span>
            <time
              dateTime={reader.readAt}
              title={exactWhen(reader.readAt, locale)}
              className="shrink-0 text-xs text-muted-foreground"
            >
              {whenLabel(reader.readAt, t, locale)}
            </time>
          </li>
        )
      })}
    </ul>
  )
}
