import type { ConfigOption } from '@/entities/config-option'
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
import { matchesSubdivision } from './segment'
import { SubdivisionFilters } from './subdivision-filters'
import { KpdSubdivision } from './kpd-subdivision'

/**
 * Лента КПД за день — карточки с текстом, листаются вбок.
 *
 * Порядок по алфавиту: времени сдачи больше нет, а искать человека глазами в
 * полусотне карточек иначе нечем.
 *
 * Не написавшие вынесены отдельным блоком, а не карточкой без текста: карточка
 * существует ради отчёта, и пустая означала бы «отчёт есть, но пустой». Раньше
 * их держали в ленте, потому что о таком дне было что сказать — время прихода;
 * теперь сказать нечего.
 */
export function DayFeed({
  report,
  subdivisions,
  isPending,
  isError,
}: {
  subdivisions?: ConfigOption[]
  report: DayReport | undefined
  isPending: boolean
  isError: boolean
}) {
  const { t } = useTranslation()
  // Открытый отчёт — один на всю ленту: диалог на каждую карточку означал бы
  // полсотни смонтированных диалогов ради одного видимого.
  const [opened, setOpened] = useState<DayEntry | null>(null)
  const [pssi, setPssi] = useState('all')
  const [secondedTo, setSecondedTo] = useState('all')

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

  const entries = report.entries.filter((entry) => matchesSubdivision(entry, pssi, secondedTo))
  const missing = report.missing.filter((person) => matchesSubdivision(person, pssi, secondedTo))

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap gap-2">
        <SubdivisionFilters
          hierarchy={subdivisions}
          people={[...report.entries, ...report.missing]}
          pssi={pssi}
          secondedTo={secondedTo}
          onPssiChange={setPssi}
          onSecondedToChange={setSecondedTo}
        />
      </div>
      {entries.length === 0 ? (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          {pssi === 'all' && secondedTo === 'all'
            ? t('activity.vEtotDenKpd')
            : t('activity.noReportsForFilters')}
        </p>
      ) : (
        <CardRail>
          {entries.map((entry) => (
            <ReportCard
              key={`report-${entry.reportId}`}
              person={entry}
              editedByAdmin={entry.editedByAdmin}
              onOpen={() => setOpened(entry)}
            >
              {/* Переносы и форматирование сотрудник ставил осмысленно. */}
              <ReportBody
                report={entry.report}
                format={entry.reportFormat}
                className="break-words text-sm"
              />
            </ReportCard>
          ))}
        </CardRail>
      )}

      <MissingBlock people={missing} />

      <ReportDialog entry={opened} onClose={() => setOpened(null)} />
    </div>
  )
}

/**
 * Отчёт целиком.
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
              <KpdSubdivision person={entry} />
              {entry.editedByAdmin ? <span>{t('activity.editedByAdmin')}</span> : null}
            </p>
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
 * Карточка КПД: кто написал и что.
 *
 * Отчёт показан превью, а не целиком: почти половина КПД длиннее четырёхсот
 * символов, и прокрутка внутри карточки означала бы второй скролл поверх
 * горизонтальной дорожки — жест уходил бы то в текст, то в ленту. Что не
 * поместилось, гасится градиентом, а вся карточка открывает отчёт целиком.
 *
 * Ширина и высота фиксированы: иначе соседние карточки разъезжались бы вслед
 * за длиной отчёта, и низ дорожки выглядел бы рваным. Высота меньше прежней —
 * кадр прихода, занимавший верхнюю половину, ушёл вместе с отметками.
 */
function ReportCard({
  person,
  editedByAdmin,
  onOpen,
  children,
}: {
  person: DayPerson
  editedByAdmin: boolean
  onOpen: () => void
  children: ReactNode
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

  return (
    <li className="flex h-72 w-80 shrink-0 snap-start overflow-hidden rounded-xl border border-border bg-card">
      {/* Кнопка, а не div с onClick: карточку открывают и с клавиатуры, а
          читающему с экрана нужно знать, что это действие, а не текст. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('activity.openReportOf', { name: person.fullName })}
        className="flex min-w-0 flex-1 cursor-pointer flex-col text-left transition-colors hover:bg-muted/30"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-1 p-3 text-left">
          <span className="font-medium">{person.fullName}</span>
          <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
            <KpdSubdivision person={person} />
            {editedByAdmin ? <span>{t('activity.editedByAdmin')}</span> : null}
          </span>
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
          {clipped ? (
            <span className="mt-1 text-xs font-medium text-primary">
              {t('activity.chitatPolnostyu')}
            </span>
          ) : null}
        </div>
      </button>
    </li>
  )
}

/**
 * Не написавшие — бэджами, а не сплошной строкой.
 *
 * Два десятка имён через запятую читаются как один абзац: чтобы найти в нём
 * конкретного человека, приходится вчитываться в текст целиком. Бэдж даёт каждому
 * имени границу, и список сканируется взглядом.
 *
 * Цвет делит его на разные случаи. Красный — человека нет в Telegram,
 * напоминание до него физически не дойдёт: это чинит администратор. Зелёный —
 * человек в системе, бот до него достучался, значит вопрос к самому сотруднику.
 * Кого от КПД освободили, здесь нет вовсе (решение владельца, 30.09): его
 * молчание не недоработка. Цвет при этом не единственный носитель
 * признака: у красного есть иконка, подпись для читающих с экрана и счётчик над
 * списком — иначе блок был бы нечитаем для тех, кто этих цветов не различает.
 *
 * Бэджи намеренно НЕ список из `li`: карточки КПД выше — единственный список на
 * странице, и тест `should_keep_the_absent_out_of_the_card_list` охраняет именно
 * это. Здесь перечисление визуальное, а имя блока читающему с экрана даёт секция.
 */
function MissingBlock({
  people,
}: {
  people: (DayPerson & { linked: boolean })[]
}) {
  const { t } = useTranslation()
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
        {t('activity.noKpdThatDay')}{' '}
        <span className="text-muted-foreground">({people.length})</span>
      </h3>
      <p className="text-xs text-muted-foreground">{t('activity.noKpdHint')}</p>
      {unlinkedCount > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t('activity.unlinkedCount', { count: unlinkedCount })}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {people.map((person) => (
          <Badge
            key={person.accountId}
            variant={person.linked ? 'secondary' : 'destructive'}
            className={cn(
              'max-w-full flex-wrap justify-start',
              person.linked &&
                'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
            )}
            title={
              person.linked
                ? person.pssiName
                : `${person.pssiName} · ${t('activity.noTelegram')}`
            }
          >
            {!person.linked && <MessageCircleOff aria-hidden />}
            <span className="truncate">{person.fullName}</span>
            {person.secondedTo ? (
              <span className="whitespace-normal text-xs font-normal">
                {t('secondment.secondedTo')}: {person.secondedTo}
              </span>
            ) : null}
            {!person.linked && (
              <span className="sr-only">— {t('activity.noTelegram')}</span>
            )}
          </Badge>
        ))}
      </div>
    </section>
  )
}
