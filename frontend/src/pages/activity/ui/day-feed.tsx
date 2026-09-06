import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageCircleOff,
  TriangleAlert,
} from 'lucide-react'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  ReportBody,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { DayEntry, DayPerson, DayReport } from '../api/activity-api'
import { ShiftPhoto } from './shift-photo'

/**
 * Лента КПД за день — карточки с кадром прихода, листаются вбок.
 *
 * Порядок отвечает на вопрос «кто сдал раньше»: сверху самый ранний сданный отчёт,
 * ниже более поздние, а в конце — отметившиеся, у которых КПД ещё нет. Отдельного
 * блока для них не осталось намеренно: это тот же человек и тот же день, просто
 * рассказать о нём пока нечего, кроме времени.
 *
 * Обложка карточки — кадр прихода, а не аватар: селфи есть у 102 смен из 123, а
 * аватар заполнен у одного человека из сорока шести. `ShiftPhoto` грузит кадр
 * только когда карточка попала в область видимости, поэтому лента на сорок
 * человек не превращается в сорок одновременных запросов — их общий
 * ThrottlerGuard считает по IP, и страница упёрлась бы в лимит на ровном месте.
 *
 * У отметившихся без КПД карточка та же, но вместо отчёта — время и объяснение,
 * почему текста нет. Отдельным блоком их не выносим: это тот же человек и тот же
 * день, просто рассказать о нём пока нечего.
 */
export function DayFeed({
  report,
  isPending,
  isError,
}: {
  report: DayReport | undefined
  isPending: boolean
  isError: boolean
}) {
  const { t } = useTranslation()
  // Открытый отчёт — один на всю ленту: диалог на каждую карточку означал бы
  // сорок смонтированных диалогов ради одного видимого.
  const [opened, setOpened] = useState<DayEntry | null>(null)

  if (isPending) {
    return (
      <p className="flex items-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t('activity.loadingDay')}
      </p>
    )
  }

  if (isError || report === undefined) {
    return (
      <p className="flex items-center gap-2 p-4 text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        {t('activity.neUdalosZagruzitDen')}
      </p>
    )
  }

  const nobodyCameAtAll =
    report.entries.length === 0 && report.withoutReport.length === 0

  return (
    <div className="space-y-4 p-4">
      {nobodyCameAtAll ? (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          {t('activity.vEtotDenNikto')}
        </p>
      ) : (
        <>
          {report.entries.length === 0 && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {t('activity.vEtotDenKpd')}
            </p>
          )}
          <CardRail>
            {report.entries.map((entry) => (
              <ShiftCard
                key={`shift-${entry.shiftId}`}
                person={entry}
                shiftId={entry.shiftId}
                span={describeSpan(entry)}
                flagsTitle={entry.flags.length > 0 ? entry.flagsTitle : null}
                onOpen={() => setOpened(entry)}
              >
                {/* Переносы и форматирование сотрудник ставил осмысленно. */}
                <ReportBody
                  report={entry.report}
                  format={entry.reportFormat}
                  className="break-words text-sm"
                />
              </ShiftCard>
            ))}
            {report.withoutReport.map((person) => (
              <ShiftCard
                key={`waiting-${person.accountId}`}
                person={person}
                shiftId={person.shiftId}
                span={describeSpan(person)}
                flagsTitle={person.flags.length > 0 ? person.flagsTitle : null}
              >
                {/* Пустая карточка у того, кто КПД не сдаёт, выглядела бы так
                    же, как у забывшего написать. Разница существенная: одного
                    надо спросить, другого — нет. */}
                {/* Тому, кто просто ещё не написал, словами это не объясняем:
                    занимать место ровно тем, чего не хватает, незачем. А вот
                    «и не должен» — другой смысл, его сказать нужно. */}
                {!person.writesKpd ? (
                  <p className="text-sm text-muted-foreground">
                    {t('activity.kpdPoDolzhnostiNe')}
                  </p>
                ) : null}
              </ShiftCard>
            ))}
          </CardRail>
        </>
      )}

      <MissingBlock
        title={t('activity.neverCheckedIn')}
        hint={t('activity.noShiftThatDay')}
        people={report.absent}
      />

      <ReportDialog entry={opened} onClose={() => setOpened(null)} />
    </div>
  )
}

/**
 * Отчёт целиком: крупный кадр и полный текст.
 *
 * Длинный КПД читать в карточке нельзя — почти половина отчётов длиннее
 * четырёхсот символов, и прокрутка внутри карточки означала бы второй скролл
 * поверх горизонтальной дорожки: жест уходил бы то в ленту, то в текст. Здесь
 * скролл один, привычный, а строка вдвое шире карточной.
 */
function ReportDialog({
  entry,
  onClose,
}: {
  entry: DayEntry | null
  onClose: () => void
}) {
  const { t } = useTranslation()

  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(next) => (next ? undefined : onClose())}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {entry !== null ? (
          <>
            <DialogHeader>
              <DialogTitle>{entry.fullName}</DialogTitle>
            </DialogHeader>
            <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              <span>{entry.pssiName}</span>
              <span className="tabular-nums">{describeSpan(entry)}</span>
            </p>
            {entry.flags.length > 0 ? (
              <p className="text-sm text-destructive">{entry.flagsTitle}</p>
            ) : null}
            <ShiftPhoto
              shiftId={entry.shiftId}
              className="h-64 w-full rounded-lg"
              emptyLabel={t('activity.noCheckinPhoto')}
            />
            <ReportBody
              report={entry.report}
              format={entry.reportFormat}
              className="space-y-2 break-words text-sm"
            />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Отрезок рабочего дня одной строкой: «09:20 → 18:14 · 8 ч 54 мин».
 *
 * Формат общий для сдавших и не сдавших — иначе в одном списке соседствовали бы два
 * разных способа написать одно и то же время.
 */
function describeSpan(shift: {
  checkinTime: string
  checkoutTime: string | null
  duration: string | null
}): string {
  // Ветка по времени ухода, а не по `isOpen`: факт тот же, но эта ветка ещё и сужает
  // тип, так что подставлять пустую строку вместо отсутствующего времени не нужно.
  if (shift.checkoutTime === null) return `${shift.checkinTime} → ещё на смене`
  const spent = shift.duration === null ? '' : ` · ${shift.duration}`
  return `${shift.checkinTime} → ${shift.checkoutTime}${spent}`
}

/**
 * Дорожка карточек: листается вбок колесом, пальцем и стрелками.
 *
 * Прокрутка с «прилипанием» (`snap`), чтобы карточка не замирала на середине.
 * Стрелки — для мыши без горизонтального колеса; на телефоне их прячем, там
 * листают пальцем.
 *
 * Это `ul` со `li` внутри, а не набор `div`: список остаётся списком для тех,
 * кто читает страницу с экрана, — карусель здесь способ показа, а не смысл.
 */
function CardRail({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const railRef = useRef<HTMLUListElement | null>(null)

  function scrollBy(direction: 1 | -1): void {
    const rail = railRef.current
    if (!rail) return
    // Шаг — видимая ширина минус карточка: так следующий экран начинается с
    // той, что была наполовину видна, и ничего не перепрыгивается.
    rail.scrollBy({ left: direction * (rail.clientWidth - 96), behavior: 'smooth' })
  }

  return (
    <div className="relative">
      <ul
        ref={railRef}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]"
      >
        {children}
      </ul>
      <div className="mt-2 hidden justify-end gap-2 sm:flex">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={t('activity.previousCards')}
          onClick={() => scrollBy(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={t('activity.nextCards')}
          onClick={() => scrollBy(1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}

/**
 * Карточка сотрудника за день: кадр прихода сверху, под ним — что сделано.
 *
 * Отчёт показан превью, а не целиком: почти половина КПД длиннее четырёхсот
 * символов, и прокрутка внутри карточки означала бы второй скролл поверх
 * горизонтальной дорожки — жест уходил бы то в текст, то в ленту. Что не
 * поместилось, гасится градиентом, а вся карточка открывает отчёт целиком.
 *
 * Ширина и высота фиксированы: иначе соседние карточки разъезжались бы вслед
 * за длиной отчёта, и низ дорожки выглядел бы рваным.
 */
function ShiftCard({
  person,
  shiftId,
  span,
  flagsTitle,
  onOpen,
  children,
}: {
  person: DayPerson
  shiftId: number
  span: string
  flagsTitle: string | null
  /** Есть — карточка кликабельна и открывает отчёт целиком. */
  onOpen?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const [clipped, setClipped] = useState(false)

  // Обрезан ли текст, решает измерение, а не длина строки: `doc`-отчёт состоит
  // из блоков, и посчитать по символам, поместится ли он, нельзя. Наблюдатель
  // вместо разовой проверки — потому что ширина карточки меняется вместе с
  // окном, а вместе с ней и число строк.
  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      setClipped(body.scrollHeight > body.clientHeight + 1)
    })
    observer.observe(body)
    return () => observer.disconnect()
  }, [children])

  const card = (
    <>
      <ShiftPhoto
        shiftId={shiftId}
        className="h-56 w-full rounded-none"
        emptyLabel={t('activity.noCheckinPhoto')}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-1 p-3 text-left">
        <span className="font-medium">{person.fullName}</span>
        <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          <span>{person.pssiName}</span>
          <span className="tabular-nums">{span}</span>
        </span>
        {flagsTitle !== null && (
          <p className="text-xs text-destructive">{flagsTitle}</p>
        )}
        {children !== undefined && (
          <div className="relative mt-1 min-h-0 flex-1">
            <div ref={bodyRef} className="h-full overflow-hidden">
              {children}
            </div>
            {clipped ? (
              // Градиент ровно цвета карточки — поэтому фон у неё непрозрачный:
              // поверх полупрозрачного любая заливка читалась бы светлой
              // полосой, а не растворением текста.
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent"
              />
            ) : null}
          </div>
        )}
        {onOpen !== undefined && clipped ? (
          <span className="mt-1 text-xs font-medium text-primary">
            {t('activity.chitatPolnostyu')}
          </span>
        ) : null}
      </div>
    </>
  )

  return (
    <li className="flex h-[28rem] w-80 shrink-0 snap-start overflow-hidden rounded-xl border border-border bg-card">
      {onOpen !== undefined ? (
        // Кнопка, а не div с onClick: карточку открывают и с клавиатуры, а
        // читающему с экрана нужно знать, что это действие, а не текст.
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Открыть отчёт: ${person.fullName}`}
          className="flex min-w-0 flex-1 cursor-pointer flex-col text-left transition-colors hover:bg-muted/30"
        >
          {card}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">{card}</div>
      )}
    </li>
  )
}

/**
 * Не отметившиеся — бэджами, а не сплошной строкой.
 *
 * Два десятка имён через запятую читаются как один абзац: чтобы найти в нём
 * конкретного человека, приходится вчитываться в текст целиком. Бэдж даёт каждому
 * имени границу, и список сканируется взглядом.
 *
 * Цвет делит его на два разных случая, которые прежде различались только скобкой
 * в конце имени. Красный — человека нет в Telegram, напоминание до него физически
 * не дойдёт: это чинит администратор. Зелёный — человек в системе, бот до него
 * достучался, значит вопрос к самому сотруднику. Цвет при этом не единственный
 * носитель признака: у красного есть иконка, подпись для читающих с экрана и
 * счётчик над списком — иначе блок был бы нечитаем для тех, кто этих двух цветов
 * не различает.
 *
 * Бэджи намеренно НЕ список из `li`: карточки смен выше — единственный список на
 * странице, и тест `should_keep_the_absent_out_of_the_card_list` охраняет именно
 * это. Здесь перечисление визуальное, а имя блока читающему с экрана даёт секция.
 */
function MissingBlock({
  title,
  hint,
  people,
}: {
  title: string
  hint: string
  people: (DayPerson & { linked: boolean })[]
}) {
  const headingId = useId()
  if (people.length === 0) return null

  const unlinkedCount = people.filter((person) => !person.linked).length

  return (
    // Имя блока привязано к заголовку: секция без имени не считается областью, и
    // читающий с экрана не поймёт, где он находится.
    <section
      aria-labelledby={headingId}
      className="rounded-md border border-dashed p-3"
    >
      <h3 id={headingId} className="text-sm font-medium">
        {title}{' '}
        <span className="text-muted-foreground">({people.length})</span>
      </h3>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {unlinkedCount > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Красным — {unlinkedCount} без Telegram: напоминание до них не доходит.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {people.map((person) => (
          <Badge
            key={person.accountId}
            variant={person.linked ? 'secondary' : 'destructive'}
            className={cn(
              'max-w-full',
              person.linked &&
                'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
            )}
            title={
              person.linked
                ? person.pssiName
                : `${person.pssiName} · нет Telegram`
            }
          >
            {!person.linked && <MessageCircleOff aria-hidden />}
            <span className="truncate">{person.fullName}</span>
            {!person.linked && <span className="sr-only">— нет Telegram</span>}
          </Badge>
        ))}
      </div>
    </section>
  )
}
