import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { useIntlLocale } from '@/shared/i18n'
import { previewOf, shortWhen, useSearchMessages } from '@/entities/chat'

// Поиск — после паузы в наборе, а не на каждую букву.
const SEARCH_DEBOUNCE_MS = 300

/** Результаты поиска по треду; выбор переносит к сообщению в ленте. */
export function SearchPanel({
  peer,
  query,
  onPick,
}: {
  peer: number
  query: string
  onPick: (seq: number) => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])
  const results = useSearchMessages(peer, debounced)

  if (query.trim().length < 2) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">{t('chat.search.hint')}</p>
  }
  // Запрос уже годный, но пауза в наборе ещё не вышла — не пугать подсказкой.
  if (debounced.trim().length < 2 || results.isLoading) {
    return (
      <div className="flex justify-center py-4">
        <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (results.isError) {
    return <p className="px-4 py-3 text-sm text-destructive">{results.error.message}</p>
  }
  if (!results.data || results.data.length === 0) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">{t('chat.search.nothing')}</p>
  }
  return (
    <ul className="max-h-72 divide-y divide-border overflow-y-auto">
      {results.data.map((message) => (
        <li key={message.id}>
          <button
            type="button"
            onClick={() => onPick(message.seq)}
            className="flex w-full flex-col gap-0.5 px-4 py-2 text-left transition-colors hover:bg-muted"
          >
            <span className="flex justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate">{message.author?.name ?? t('chat.formerEmployee')}</span>
              <time dateTime={message.createdAt}>{shortWhen(message.createdAt, locale)}</time>
            </span>
            <span className="line-clamp-2 text-sm">{previewOf(message, t)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
