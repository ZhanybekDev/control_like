import {
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Loader2, MessageSquare } from 'lucide-react'
import { useIntlLocale } from '@/shared/i18n'
import {
  dayKey,
  dayLabel,
  systemText,
  type ChatMessage,
} from '@/entities/chat'
import { MessageBubble, type BubbleContext } from './message-bubble'

const LOAD_OLDER_THRESHOLD_PX = 200
const AT_BOTTOM_THRESHOLD_PX = 80
const FLASH_MS = 1600
const ESTIMATED_ROW_PX = 72
const OVERSCAN = 8
// Сообщения одного автора подряд в пределах пяти минут — одна серия: подпись
// и аватар только у первого.
const SERIES_GAP_MS = 5 * 60 * 1000

export interface TranscriptHandle {
  /** Прокрутить к сообщению и подсветить; false — его нет среди загруженных. */
  reveal: (seq: number) => boolean
  scrollToEnd: () => void
}

function continues(message: ChatMessage, previous: ChatMessage | undefined): boolean {
  if (!previous || previous.kind === 'system' || message.kind === 'system') return false
  if (!message.author || previous.author?.userId !== message.author.userId) return false
  const gap = new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime()
  return (
    gap < SERIES_GAP_MS &&
    dayKey(new Date(message.createdAt)) === dayKey(new Date(previous.createdAt))
  )
}

export const Transcript = memo(function Transcript({
  ref,
  messages,
  context,
  firstUnreadSeq,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onVisibleSeqChange,
}: {
  ref: Ref<TranscriptHandle>
  messages: ChatMessage[]
  context: BubbleContext
  /** Первое непрочитанное на момент открытия — перед ним полоса «Новые». */
  firstUnreadSeq: number | null
  hasOlder: boolean
  loadingOlder: boolean
  onLoadOlder: () => void
  onVisibleSeqChange: (seq: number) => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const viewport = useRef<HTMLDivElement>(null)
  const previousScrollHeight = useRef(0)
  const fetchingOlder = useRef(false)
  const atBottom = useRef(true)
  const initialised = useRef(false)
  const [flashSeq, setFlashSeq] = useState<number | null>(null)

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => ESTIMATED_ROW_PX,
    overscan: OVERSCAN,
    getItemKey: (index) => messages[index].id,
    useFlushSync: false,
  })

  const virtualizerRef = useRef(virtualizer)
  const visibleRef = useRef(onVisibleSeqChange)
  useEffect(() => {
    virtualizerRef.current = virtualizer
    visibleRef.current = onVisibleSeqChange
  })

  useImperativeHandle(
    ref,
    () => ({
      reveal: (seq) => {
        const index = messages.findIndex((message) => message.seq === seq)
        if (index < 0) return false
        virtualizerRef.current.scrollToIndex(index, { align: 'center' })
        setFlashSeq(seq)
        return true
      },
      scrollToEnd: () => {
        atBottom.current = true
        if (messages.length > 0) {
          virtualizerRef.current.scrollToIndex(messages.length - 1, { align: 'end' })
        }
      },
    }),
    [messages],
  )

  const items = virtualizer.getVirtualItems()
  const lastVisibleIndex = items.length > 0 ? items[items.length - 1].index : -1
  useEffect(() => {
    const message = messages[lastVisibleIndex]
    if (message) visibleRef.current(message.seq)
  }, [lastVisibleIndex, messages])

  const newestSeq = messages.at(-1)?.seq ?? 0
  useLayoutEffect(() => {
    const element = viewport.current
    // Догрузили прошлое — удержать то, что было на экране, на месте.
    if (previousScrollHeight.current && element) {
      element.scrollTop += element.scrollHeight - previousScrollHeight.current
      previousScrollHeight.current = 0
      return
    }
    if (messages.length > 0 && (atBottom.current || !initialised.current)) {
      initialised.current = true
      virtualizerRef.current.scrollToIndex(messages.length - 1, { align: 'end' })
    }
  }, [newestSeq, messages.length])

  useEffect(() => {
    if (!loadingOlder) fetchingOlder.current = false
  }, [loadingOlder])

  useEffect(() => {
    if (flashSeq === null) return
    const timer = setTimeout(() => setFlashSeq(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flashSeq])

  const onScroll = () => {
    const element = viewport.current
    if (!element) return
    atBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < AT_BOTTOM_THRESHOLD_PX
    if (fetchingOlder.current || loadingOlder || !hasOlder) return
    if (element.scrollTop < LOAD_OLDER_THRESHOLD_PX) {
      fetchingOlder.current = true
      previousScrollHeight.current = element.scrollHeight
      onLoadOlder()
    }
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
        <MessageSquare aria-hidden className="size-8" strokeWidth={1.5} />
        <p className="text-sm">{t('chat.emptyThread')}</p>
      </div>
    )
  }

  return (
    <div
      ref={viewport}
      onScroll={onScroll}
      className="min-h-0 flex-1 overflow-y-auto pb-2"
      role="log"
      aria-live="polite"
      aria-label={t('chat.messages')}
    >
      {loadingOlder ? (
        <div className="flex justify-center py-2">
          <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : null}
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {items.map((row) => {
          const message = messages[row.index]
          const previous = messages[row.index - 1]
          const newDay =
            !previous ||
            dayKey(new Date(previous.createdAt)) !== dayKey(new Date(message.createdAt))
          const unreadStart =
            firstUnreadSeq !== null &&
            message.seq === firstUnreadSeq &&
            message.authorCabinetId !== context.myCabinetId
          return (
            <div
              key={row.key}
              ref={virtualizer.measureElement}
              data-index={row.index}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              {newDay ? (
                <div className="flex justify-center px-4 pt-3 pb-1">
                  <span className="rounded-full border border-border bg-background px-3 py-0.5 text-xs font-medium text-muted-foreground">
                    {dayLabel(message.createdAt, t, locale)}
                  </span>
                </div>
              ) : null}
              {unreadStart ? (
                <div className="my-2 flex items-center gap-2 px-4 text-xs font-medium text-primary">
                  <span className="h-px flex-1 bg-primary/30" />
                  {t('chat.newMessages')}
                  <span className="h-px flex-1 bg-primary/30" />
                </div>
              ) : null}
              {message.kind === 'system' ? (
                <div className="flex justify-center px-4 py-1.5">
                  <p className="max-w-[85%] rounded-full bg-muted px-3 py-1 text-center text-xs text-muted-foreground">
                    {systemText(message, t)}
                  </p>
                </div>
              ) : (
                <MessageBubble
                  message={message}
                  context={context}
                  continued={!newDay && !unreadStart && continues(message, previous)}
                  flash={flashSeq === message.seq}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
})
