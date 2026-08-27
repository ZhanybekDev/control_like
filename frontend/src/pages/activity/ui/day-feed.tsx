import { useId } from 'react'
import { Loader2, TriangleAlert } from 'lucide-react'
import { ReportBody, UserAvatar } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { DayPerson, DayReport } from '../api/activity-api'

/**
 * Лента КПД за день.
 *
 * Отчёты идут перепиской: кто, когда пришёл и ушёл, и что написал. Текст не
 * обрезается — руководитель открывает раздел именно читать.
 *
 * Аватары рисуются инициалами, `src` не передаётся. Фото сотрудников тянутся поштучно
 * через `GET /accounts/:id/avatar`, и лента на сорок человек дала бы сорок запросов,
 * которые общий ThrottlerGuard считает по IP: страница упёрлась бы в лимит на ровном
 * месте. На этих граблях уже стояла миниатюра кадра прихода.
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
  if (isPending) {
    return (
      <p className="flex items-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Загружаю день…
      </p>
    )
  }

  if (isError || report === undefined) {
    return (
      <p className="flex items-center gap-2 p-4 text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        Не удалось загрузить день. Обновите страницу.
      </p>
    )
  }

  const nobodyCameAtAll =
    report.entries.length === 0 && report.withoutReport.length === 0

  return (
    <div className="space-y-4 p-4">
      {nobodyCameAtAll ? (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          В этот день никто не отмечался.
        </p>
      ) : (
        report.entries.map((entry) => (
          <article key={entry.shiftId} className="flex gap-3">
            <UserAvatar name={entry.fullName} className="size-9 text-xs" />
            <div className="min-w-0 flex-1 rounded-lg rounded-tl-none bg-muted/50 p-3">
              <header className="mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-medium">{entry.fullName}</span>
                <span className="text-xs text-muted-foreground">
                  {entry.pssiName}
                </span>
                <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                  {entry.checkinTime} →{' '}
                  {entry.isOpen ? 'ещё на смене' : entry.checkoutTime}
                  {entry.duration !== null && ` · ${entry.duration}`}
                </span>
              </header>
              {entry.flags.length > 0 && (
                <p className="mb-1 text-xs text-destructive">
                  {entry.flagsTitle}
                </p>
              )}
              {/* Переносы и форматирование сотрудник ставил осмысленно. */}
              <ReportBody
                report={entry.report}
                format={entry.reportFormat}
                className="break-words text-sm"
              />
            </div>
          </article>
        ))
      )}

      {report.entries.length === 0 && !nobodyCameAtAll && (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          В этот день КПД не сдал никто.
        </p>
      )}

      <MissingBlock
        title="Без отчёта"
        hint="Отметились, но КПД не написали."
        people={report.withoutReport}
        note={(person) => (person.isOpen ? 'смена ещё идёт' : null)}
      />
      <MissingBlock
        title="Не отмечались вовсе"
        hint="Смены за этот день нет."
        people={report.absent}
        note={(person) => (person.linked ? null : 'нет Telegram')}
      />
    </div>
  )
}

/**
 * Список не сдавших — перечислением, а не карточками.
 *
 * На сотне сотрудников карточки растянули бы подвал длиннее самой ленты, а список
 * читают целиком одним взглядом: он нужен, чтобы назвать имена, а не изучать каждого.
 */
function MissingBlock<T extends DayPerson>({
  title,
  hint,
  people,
  note,
}: {
  title: string
  hint: string
  people: T[]
  note: (person: T) => string | null
}) {
  const headingId = useId()
  if (people.length === 0) return null

  return (
    // Имя блока привязано к заголовку: секция без имени не считается областью, и
    // читающий с экрана не поймёт, в каком из двух списков он находится.
    <section
      aria-labelledby={headingId}
      className="rounded-md border border-dashed p-3"
    >
      <h3 id={headingId} className="text-sm font-medium">
        {title}{' '}
        <span className="text-muted-foreground">({people.length})</span>
      </h3>
      <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
      <p className="text-sm">
        {people.map((person, index) => {
          const mark = note(person)
          return (
            <span key={person.accountId}>
              {index > 0 && ', '}
              <span className={cn(mark !== null && 'text-muted-foreground')}>
                {person.fullName}
                {mark !== null && ` (${mark})`}
              </span>
            </span>
          )
        })}
      </p>
    </section>
  )
}
