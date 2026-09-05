import { useId, type ReactNode } from 'react'
import { Loader2, MessageCircleOff, TriangleAlert } from 'lucide-react'
import { Badge, ReportBody, UserAvatar } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { DayPerson, DayReport } from '../api/activity-api'

/**
 * Лента КПД за день — сплошные карточки, одна на сотрудника.
 *
 * Порядок отвечает на вопрос «кто сдал раньше»: сверху самый ранний сданный отчёт,
 * ниже более поздние, а в конце — отметившиеся, у которых КПД ещё нет. Отдельного
 * блока для них не осталось намеренно: это тот же человек и тот же день, просто
 * рассказать о нём пока нечего, кроме времени.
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
        <>
          {report.entries.length === 0 && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              В этот день КПД не сдал никто.
            </p>
          )}
          <ul className="space-y-3">
            {report.entries.map((entry) => (
              <ShiftCard
                key={`shift-${entry.shiftId}`}
                person={entry}
                span={describeSpan(entry)}
                flagsTitle={entry.flags.length > 0 ? entry.flagsTitle : null}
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
                span={describeSpan(person)}
                flagsTitle={person.flags.length > 0 ? person.flagsTitle : null}
              >
                {/* Пустая карточка у того, кто КПД не сдаёт, выглядела бы так
                    же, как у забывшего написать. Разница существенная: одного
                    надо спросить, другого — нет. */}
                {!person.writesKpd ? (
                  <p className="text-xs text-muted-foreground">
                    КПД по должности не требуется
                  </p>
                ) : null}
              </ShiftCard>
            ))}
          </ul>
        </>
      )}

      <MissingBlock
        title="Не отмечались вовсе"
        hint="Смены за этот день нет."
        people={report.absent}
      />
    </div>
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
 * Карточка сотрудника за день: аватар в шапке, отчёт под ней во всю ширину.
 *
 * Раньше аватар был квадратом, приклеенным к левому краю карточки. Высота
 * карточки зависит от длины отчёта, а квадрат фиксирован — под ним оставалась
 * полоса фона, и он читался как обрезанный блок, висящий в углу. Растянуть его
 * на всю высоту нельзя: отчёты бывают в экран длиной, и колонка с инициалами
 * посреди пустоты выглядела бы ещё хуже.
 *
 * Поэтому аватар стал круглым и встал в строку с именем — как и везде в
 * приложении. Отчёт при этом получает всю ширину карточки.
 *
 * `children` может не быть: у того, кто ещё не написал КПД, известно только время,
 * и карточка честно состоит из одной шапки, вместо того чтобы занимать место
 * объяснением, что текста нет.
 */
function ShiftCard({
  person,
  span,
  flagsTitle,
  children,
}: {
  person: DayPerson
  span: string
  flagsTitle: string | null
  children?: ReactNode
}) {
  return (
    <li className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <UserAvatar
          name={person.fullName}
          className="size-9 bg-muted text-xs"
        />
        <span className="font-medium">{person.fullName}</span>
        <span className="text-xs text-muted-foreground">{person.pssiName}</span>
        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
          {span}
        </span>
      </header>
      {flagsTitle !== null && (
        <p className="mt-2 text-xs text-destructive">{flagsTitle}</p>
      )}
      {children !== undefined && <div className="mt-2">{children}</div>}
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
