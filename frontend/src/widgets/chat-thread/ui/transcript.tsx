import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Virtualizer, type VirtualizerHandle } from 'virtua'
import { Loader2, MessageSquare } from 'lucide-react'
import { cn } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import { CheckOverlay } from '@/shared/ui'
import { dayLabel, PersonAvatar, systemText, type ChatMessage } from '@/entities/chat'
import { useDragSelect } from '../lib/drag-select'
import { canSelect } from '../lib/selection'
import { groupTranscript, sameItem, type TranscriptItem } from '../lib/series'
import { MessageBubble, type BubbleContext } from './message-bubble'

const LOAD_OLDER_THRESHOLD_PX = 400
const AT_BOTTOM_THRESHOLD_PX = 80
const FLASH_MS = 1600
// Первый показ: прижимать к низу, пока высота ленты не устоится (строки
// меряются по мере отрисовки), но не дольше полусекунды.
const SETTLE_STABLE_FRAMES = 2
const SETTLE_MAX_FRAMES = 30
// Переход к сообщению: пока оно центруется, прошлое не догружается — иначе
// страница сверху сдвинула бы номера строк посреди прокрутки.
const REVEAL_HOLD_MS = 1500

export interface TranscriptHandle {
  /** Прокрутить к сообщению и подсветить; false — его нет среди загруженных. */
  reveal: (seq: number) => boolean
  scrollToEnd: () => void
}

const rowOf = (frame: HTMLElement, seq: number) =>
  frame.querySelector<HTMLElement>(`[data-seq="${seq}"]`)

/**
 * Последнее сообщение строки, начатое выше нижнего края ленты. Серия бывает
 * выше экрана, и прочитанной считается только её видимая часть.
 */
function lastStartedSeq(item: TranscriptItem, frame: HTMLElement): number {
  const edge = frame.getBoundingClientRect().bottom
  const rows =
    frame
      .querySelector(`[data-item="${item.key}"]`)
      ?.querySelectorAll<HTMLElement>('[data-seq]') ?? []
  for (let index = rows.length - 1; index > 0; index -= 1) {
    if (rows[index].getBoundingClientRect().top < edge) return Number(rows[index].dataset.seq)
  }
  // Строка пересекает нижний край — значит, её начало уже на экране.
  return item.messages[0].seq
}

/** Концы загруженной ленты — чтобы отличить подгрузку прошлого от нового сообщения. */
interface Edges {
  firstId: number | null
  lastId: number | null
  /** Последнее изменение — страница прошлого сверху: держать экран от низа. */
  prepended: boolean
}

/**
 * Лента треда на `virtua`: в DOM только видимое плюс запас по краям, сколько
 * бы истории ни подгрузилось. Строка виртуализатора — серия сообщений одного
 * автора целиком: только внутри общего блока аватар может ехать по серии.
 *
 * Подгрузка прошлого идёт сверху, и `shift` велит виртуализатору держать экран
 * от нижнего края — то, что человек читал, не сдвигается ни на пиксель и не
 * пропадает на кадр. Спиннер висит поверх ленты, а не в ней: иначе он сам
 * раздвигал бы её на свою высоту.
 */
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
  const content = useRef<HTMLDivElement>(null)
  const list = useRef<VirtualizerHandle>(null)
  const atBottom = useRef(true)
  const olderRequested = useRef(false)
  const olderHeldUntil = useRef(0)
  const [settled, setSettled] = useState(false)
  const [flashSeq, setFlashSeq] = useState<number | null>(null)
  const items = useMemo(
    () => groupTranscript(messages, firstUnreadSeq, context.myCabinetId),
    [messages, firstUnreadSeq, context.myCabinetId],
  )

  const firstId = messages[0]?.id ?? null
  const lastId = messages.at(-1)?.id ?? null
  const hasMessages = lastId !== null
  const [edges, setEdges] = useState<Edges>({ firstId, lastId, prepended: false })
  if (edges.firstId !== firstId || edges.lastId !== lastId) {
    setEdges({
      firstId,
      lastId,
      prepended: edges.firstId !== null && firstId !== edges.firstId && lastId === edges.lastId,
    })
  }

  useDragSelect({
    viewport,
    enabled: hasMessages && !context.readOnly,
    messages,
    selection: context.selection,
    onSelect: context.actions.onSelectMessages,
  })

  const latest = useRef({ items, hasOlder, loadingOlder, onLoadOlder, onVisibleSeqChange, settled })
  // Расчёт видимого ниже выполняется в layout effect: он должен видеть
  // сообщения текущего render, включая только что пришедшее по сокету.
  useLayoutEffect(() => {
    latest.current = { items, hasOlder, loadingOlder, onLoadOlder, onVisibleSeqChange, settled }
  })

  // Помощники читают только ref'ы — один экземпляр на всю жизнь ленты.
  const pinToBottom = useCallback(() => {
    const element = viewport.current
    if (element) element.scrollTop = element.scrollHeight
  }, [])

  const reportVisible = useCallback(() => {
    const handle = list.current
    const frame = viewport.current
    const { items: current, onVisibleSeqChange: report } = latest.current
    if (
      !latest.current.settled || !handle || !frame ||
      handle.viewportSize <= 0 || current.length === 0
    ) return
    if (handle.scrollSize <= handle.viewportSize) {
      const last = current[current.length - 1]
      report(last.messages[last.messages.length - 1].seq)
      return
    }
    const index = handle.findItemIndex(handle.scrollOffset + handle.viewportSize - 1)
    report(lastStartedSeq(current[Math.min(index, current.length - 1)], frame))
  }, [])

  const loadOlderIfNear = useCallback((offset: number) => {
    const { hasOlder: older, loadingOlder: loading, onLoadOlder: load } = latest.current
    if (!older || loading || olderRequested.current) return
    if (performance.now() < olderHeldUntil.current) return
    if (offset < LOAD_OLDER_THRESHOLD_PX) {
      olderRequested.current = true
      load()
    }
  }, [])

  // «У низа» — по настоящей раскладке, а не по оценкам виртуализатора: пока
  // строки не измерены, его сумма высот расходится с экраном.
  const onScroll = (offset: number) => {
    const element = viewport.current
    if (!element) return
    atBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < AT_BOTTOM_THRESHOLD_PX
    reportVisible()
    loadOlderIfNear(offset)
  }

  useImperativeHandle(
    ref,
    () => ({
      reveal: (seq) => {
        const indexOf = () =>
          latest.current.items.findIndex((item) =>
            item.messages.some((message) => message.seq === seq),
          )
        if (indexOf() < 0) return false
        atBottom.current = false
        olderHeldUntil.current = performance.now() + REVEAL_HOLD_MS
        // Сначала — к серии, чтобы она отрисовалась; затем к самой строке
        // внутри неё: серия бывает выше экрана. Цель задаётся виртуализатору
        // смещением от начала серии, а не прокруткой вручную: пока строки
        // вокруг меряются, он сам держит цель и перебил бы ручную поправку.
        // Смещение пересчитывается, пока растёт сама серия (догружаются фото).
        let frames = 0
        let lastOffset = Number.NaN
        const center = () => {
          const handle = list.current
          const frame = viewport.current
          const index = indexOf()
          if (!handle || !frame || index < 0) return
          const row = rowOf(frame, seq)
          const holder = row?.closest<HTMLElement>('[data-item]')
          if (row && holder) {
            const target = row.getBoundingClientRect()
            const offset =
              target.top -
              holder.getBoundingClientRect().top +
              target.height / 2 -
              handle.viewportSize / 2
            if (Math.abs(offset - lastOffset) < 1) return
            lastOffset = offset
            handle.scrollToIndex(index, { align: 'start', offset })
          } else {
            handle.scrollToIndex(index, { align: 'center' })
          }
          frames += 1
          if (frames < SETTLE_MAX_FRAMES) requestAnimationFrame(center)
        }
        center()
        setFlashSeq(seq)
        return true
      },
      scrollToEnd: () => {
        atBottom.current = true
        pinToBottom()
      },
    }),
    [pinToBottom],
  )

  // Новое сообщение внизу: если человек и так был у низа — показать его.
  useLayoutEffect(() => {
    if (lastId === null) return
    if (atBottom.current) pinToBottom()
    reportVisible()
  }, [lastId, settled, pinToBottom, reportVisible])

  // Первый показ — сразу внизу. Пока виртуализатор меряет строки, лента скрыта
  // и прижимается к низу каждый кадр: иначе мелькнуло бы начало страницы, а
  // карточки выше оценки вытолкнули бы последние сообщения за экран.
  useLayoutEffect(() => {
    if (settled || !hasMessages) return
    pinToBottom()
    let frame = 0
    let frames = 0
    let stableFrames = 0
    let lastHeight = -1
    const tick = () => {
      const element = viewport.current
      if (!element) return
      pinToBottom()
      stableFrames = element.scrollHeight === lastHeight ? stableFrames + 1 : 0
      lastHeight = element.scrollHeight
      frames += 1
      if (stableFrames >= SETTLE_STABLE_FRAMES || frames >= SETTLE_MAX_FRAMES) {
        atBottom.current = true
        setSettled(true)
        // Первая страница не заполнила экран: прокрутки не будет — догрузить сразу.
        loadOlderIfNear(element.scrollTop)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [settled, hasMessages, pinToBottom, loadOlderIfNear])

  // Догружаются фото и превью, растёт поле ввода, открывается клавиатура
  // телефона — у низа лента остаётся у низа.
  useEffect(() => {
    const element = content.current
    const frame = viewport.current
    if (!element || !frame) return
    let visibilityFrame = 0
    const observer = new ResizeObserver(() => {
      if (atBottom.current) pinToBottom()
      // Виртуализатор тоже измеряется через ResizeObserver: читаем диапазон
      // после применения его новых размеров, включая экранную клавиатуру.
      cancelAnimationFrame(visibilityFrame)
      visibilityFrame = requestAnimationFrame(reportVisible)
    })
    observer.observe(element)
    observer.observe(frame)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(visibilityFrame)
    }
  }, [hasMessages, pinToBottom, reportVisible])

  useEffect(() => {
    if (loadingOlder) return
    olderRequested.current = false
    // Страница прошлого не заполнила экран — прокручивать нечего, догрузить сразу.
    const handle = list.current
    if (handle && handle.scrollSize <= handle.viewportSize) loadOlderIfNear(0)
  }, [loadingOlder, firstId, loadOlderIfNear])

  useEffect(() => {
    if (flashSeq === null) return
    const timer = setTimeout(() => setFlashSeq(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flashSeq])

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
        <MessageSquare aria-hidden className="size-8" strokeWidth={1.5} />
        <p className="text-sm">{t('chat.emptyThread')}</p>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={viewport}
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]',
          // Отступы строки пузыря — одним местом: по ним же стоит колонка
          // аватара серии (Series), и разъехаться они не могут.
          '[--bubble-pad-top:--spacing(2)] [--bubble-pad-x:--spacing(3)] [--select-indent:--spacing(9)]',
          !settled && 'invisible',
        )}
        role="log"
        aria-live="polite"
        aria-label={t('chat.messages')}
      >
        {/* Короткий тред прижат к низу, как в мессенджерах. */}
        <div aria-hidden className="grow" />
        <div ref={content}>
          <Virtualizer
            ref={list}
            data={items}
            shift={edges.prepended}
            scrollRef={viewport}
            onScroll={onScroll}
          >
            {(item) => (
              <TranscriptRow
                key={item.key}
                item={item}
                context={context}
                flashSeq={
                  flashSeq !== null && item.messages.some((message) => message.seq === flashSeq)
                    ? flashSeq
                    : null
                }
                dayText={item.newDay ? dayLabel(item.messages[0].createdAt, t, locale) : null}
              />
            )}
          </Virtualizer>
        </div>
        <div aria-hidden className="h-2 shrink-0" />
      </div>
      {loadingOlder ? (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">
          <span className="rounded-full border border-border bg-background p-1.5 shadow-sm">
            <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
          </span>
        </div>
      ) : null}
    </div>
  )
})

const TranscriptRow = memo(function TranscriptRow({
  item,
  context,
  flashSeq,
  dayText,
}: {
  item: TranscriptItem
  context: BubbleContext
  /** Подсвеченное сообщение, если оно в этой строке. */
  flashSeq: number | null
  /** Подпись плашки дня; null — строка не открывает день. */
  dayText: string | null
}) {
  const { t } = useTranslation()
  const head = item.messages[0]
  return (
    <div data-item={item.key}>
      {dayText !== null ? (
        <div className="flex justify-center px-4 pt-3 pb-1">
          <span className="rounded-full border border-border bg-background px-3 py-0.5 text-xs font-medium text-muted-foreground">
            {dayText}
          </span>
        </div>
      ) : null}
      {item.unreadStart ? (
        <div className="my-2 flex items-center gap-2 px-4 text-xs font-medium text-primary">
          <span className="h-px flex-1 bg-primary/30" />
          {t('chat.newMessages')}
          <span className="h-px flex-1 bg-primary/30" />
        </div>
      ) : null}
      {head.kind === 'system' ? (
        <div
          data-seq={head.seq}
          className={cn(context.selection !== null && 'pl-(--select-indent)')}
        >
          <div className="flex justify-center px-4 py-1.5">
            <p className="max-w-[85%] rounded-full bg-muted px-3 py-1 text-center text-xs text-muted-foreground">
              {systemText(head, t)}
            </p>
          </div>
        </div>
      ) : (
        <Series item={item} context={context} flashSeq={flashSeq} />
      )}
    </div>
  )
},
// Пересчёт серий даёт новые объекты строк на каждое сообщение — сравнивать по
// содержимому, иначе перерисовывались бы все строки на экране.
(previous, next) =>
  previous.context === next.context &&
  previous.flashSeq === next.flashSeq &&
  previous.dayText === next.dayText &&
  sameItem(previous.item, next.item))

/**
 * Серия одного автора. Аватар лежит в колонке во всю её высоту и прилипает к
 * низу ленты: пока конец серии ниже экрана, он внизу экрана у видимых
 * сообщений, а когда конец серии на экране — у последнего сообщения. Выше
 * первого сообщения колонка его не пускает.
 */
function Series({
  item,
  context,
  flashSeq,
}: {
  item: TranscriptItem
  context: BubbleContext
  flashSeq: number | null
}) {
  const { messages } = item
  const { author, authorCabinetId } = messages[0]
  const mine = authorCabinetId === context.myCabinetId
  return (
    <div className="relative">
      {messages.map((message, index) => (
        <SeriesMessage
          key={message.id}
          message={message}
          context={context}
          first={index === 0}
          flash={flashSeq === message.seq}
        />
      ))}
      {author ? (
        // Колонка стоит по отступам строки пузыря (переменные задаёт лента):
        // сверху — отступ первого сообщения, сбоку — поле строки и отступ
        // режима выбора. Щелчок проходит сквозь неё — в выборе он отмечает сообщение.
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute top-(--bubble-pad-top) bottom-0 flex w-8 flex-col justify-end',
            mine
              ? 'right-(--bubble-pad-x)'
              : context.selection !== null
                ? 'left-[calc(var(--bubble-pad-x)+var(--select-indent))]'
                : 'left-(--bubble-pad-x)',
          )}
        >
          {/* Низ ленты — полоса `h-2` под последним сообщением. */}
          <PersonAvatar person={author} className="sticky bottom-2 size-8 text-xs" />
        </div>
      ) : null}
    </div>
  )
}

const SeriesMessage = memo(function SeriesMessage({
  message,
  context,
  first,
  flash,
}: {
  message: ChatMessage
  context: BubbleContext
  first: boolean
  flash: boolean
}) {
  const { t } = useTranslation()
  const selecting = context.selection !== null
  const selectable = selecting && canSelect(message)
  const entry = context.selection?.get(message.id)
  const selected = selectable && entry !== undefined
  // Из альбома выбраны не все фото.
  const partial = selected && entry !== null
  return (
    <div
      data-seq={message.seq}
      className={cn(
        'relative transition-colors',
        selecting && 'pl-(--select-indent)',
        selected && 'bg-primary/10',
      )}
    >
      <MessageBubble
        message={message}
        context={context}
        first={first}
        flash={flash}
      />
      {selectable ? (
        // Поверх всей строки: в выборе клик по фото или ссылке не открывает
        // их, а отмечает сообщение.
        <CheckOverlay
          checked={partial ? 'mixed' : selected}
          onToggle={() => context.actions.onToggleSelected(message)}
          onContextMenu={(event) => {
            event.preventDefault()
            context.actions.onToggleSelected(message)
          }}
          label={t('chat.selection.toggle')}
          className="z-10 items-center pl-3"
        />
      ) : null}
    </div>
  )
})
