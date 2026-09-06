import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  Cake,
  ChevronLeft,
  ChevronRight,
  Loader2,
  TriangleAlert,
} from 'lucide-react'
import { Button } from '@/shared/ui'
import {
  birthdayTimeline,
  todayInAppZone,
  useDirectory,
  useMyAccount,
  type DirectoryEntry,
  type CalendarScope,
  type TimelineBirthday,
} from '@/entities/account'
import { AccountDetailsDialog } from '@/features/account-details'
import { dayLabel } from '../lib/date-label'
import { BirthdayCard, NoBirthdayTodayCard } from './birthday-card'

// Смещение, на которое нужно подвинуть ленту, чтобы карточка встала в середину.
// Считается по прямоугольникам, а не по `offsetLeft`: смещение отсчитывается от
// ближайшего позиционированного предка, а лента таковым не является.
function offsetToCenter(track: HTMLElement, card: HTMLElement): number {
  const cardBox = card.getBoundingClientRect()
  const trackBox = track.getBoundingClientRect()
  return cardBox.left + cardBox.width / 2 - (trackBox.left + trackBox.width / 2)
}

// Карточка, ближайшая к середине ленты прямо сейчас. Индекс не хранится в
// состоянии намеренно: ленту крутят ещё и пальцем, и колесом — сохранённый
// индекс разошёлся бы с тем, что человек видит.
function centeredIndex(track: HTMLElement): number {
  let best = 0
  let bestDistance = Infinity

  for (const [index, card] of Array.from(track.children).entries()) {
    const distance = Math.abs(offsetToCenter(track, card as HTMLElement))
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }

  return best
}

/**
 * Карусель дней рождения коллег по своему ПССИ: слева недавно прошедшие, по
 * центру сегодняшний, справа предстоящие. Если сегодня дней рождения нет, по
 * центру встаёт ближайший предстоящий.
 *
 * Скоуп тот же, что у календаря: человек видит только своё подразделение, а
 * логин без привязанной карточки сотрудника не относится ни к одному ПССИ —
 * ему показывается объяснение, а не чужие дни рождения.
 */
export function BirthdayCarousel() {
  const { t } = useTranslation()
  // Момент запуска фиксируется один раз: иначе «сегодня» поехало бы при каждой
  // перерисовке.
  const today = useMemo(() => todayInAppZone(new Date()), [])

  const accountsQuery = useDirectory()
  const myAccountQuery = useMyAccount()

  const scrollerRef = useRef<HTMLUListElement>(null)
  const focusRef = useRef<HTMLLIElement>(null)
  const [viewing, setViewing] = useState<DirectoryEntry | null>(null)

  const pssiName = myAccountQuery.data?.pssiName ?? null
  const scope = useMemo<CalendarScope | null>(
    () => (pssiName === null ? null : { today, pssiName }),
    [today, pssiName],
  )

  const events = useMemo(
    () =>
      scope === null || accountsQuery.data === undefined
        ? []
        : birthdayTimeline(accountsQuery.data, scope),
    [accountsQuery.data, scope],
  )

  // Первое неотрицательное `daysUntil` — сегодняшний день рождения либо
  // ближайший предстоящий. Лента отсортирована, поэтому findIndex достаточно;
  // -1 означает, что все дни рождения уже прошли — граница «сегодня» тогда в
  // самом конце.
  const upcomingIndex = events.findIndex((event) => event.daysUntil >= 0)
  const todayIndex = upcomingIndex === -1 ? events.length : upcomingIndex
  const hasBirthdayToday = events.some((event) => event.daysUntil === 0)

  // Карточка-заглушка встаёт ровно на границу прошедших и предстоящих, и лента
  // открывается на ней: иначе в день без праздников центр ленты занимала бы
  // чужая дата, и «сегодня» приходилось бы вычислять глазами.
  const slides: (TimelineBirthday | null)[] = hasBirthdayToday
    ? events
    : [...events.slice(0, todayIndex), null, ...events.slice(todayIndex)]
  const focusIndex = todayIndex
  const todayLabel = dayLabel(today.day, today.month)

  useEffect(() => {
    const track = scrollerRef.current
    const card = focusRef.current
    if (track === null || card === null) return

    // Мгновенно, без анимации: на открытии страницы лента должна уже стоять на
    // сегодняшнем дне, а не доезжать до него на глазах.
    track.scrollTo({ left: track.scrollLeft + offsetToCenter(track, card) })
  }, [focusIndex])

  // Шаг к соседней карточке, а не на фиксированное число пикселей: со
  // `scroll-snap: mandatory` браузер после программной прокрутки доводит ленту
  // до ближайшей точки привязки и сдвиг «на ширину карточки» возвращался назад.
  function step(direction: 1 | -1) {
    const track = scrollerRef.current
    if (track === null) return

    const next = centeredIndex(track) + direction
    const card = track.children[next]
    if (card === undefined) return

    track.scrollTo({
      left: track.scrollLeft + offsetToCenter(track, card as HTMLElement),
      behavior: 'smooth',
    })
  }

  const isPending = accountsQuery.isPending || myAccountQuery.isPending
  const isError = accountsQuery.isError || myAccountQuery.isError

  return (
    <section
      aria-label={t('birthdays.title')}
      className="space-y-4 rounded-2xl border border-border/70 bg-card/40 p-5"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Cake className="size-4" />
          Дни рождения
        </h2>

        <div className="flex items-center gap-2">
          <Link
            to="/calendar"
            className="text-sm font-medium text-primary hover:underline"
          >
            Календарь
          </Link>
          {/* Стрелки живут в шапке, а не поверх ленты: там они накрывали бы
              крайние карточки. Трекпад и колесо работают и без них — стрелки
              нужны мыши без горизонтальной прокрутки. */}
          {events.length > 0 ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('birthdays.previous')}
                onClick={() => step(-1)}
                className="size-8 rounded-full"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('birthdays.next')}
                onClick={() => step(1)}
                className="size-8 rounded-full"
              >
                <ChevronRight className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {isPending ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Загрузка…
        </div>
      ) : isError ? (
        <div className="flex items-center gap-2 py-6 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          Не удалось загрузить список сотрудников.
        </div>
      ) : scope === null ? (
        <p className="text-sm text-muted-foreground">
          Ваш логин не привязан к профилю сотрудника, поэтому ПССИ неизвестно —{' '}
          <Link
            to="/profile"
            className="font-medium text-primary hover:underline"
          >
            откройте профиль
          </Link>
          , чтобы проверить данные.
        </p>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Дни рождения появятся, когда у коллег по ПССИ будет заполнена дата
          рождения.
        </p>
      ) : (
        <ul
          ref={scrollerRef}
          // `px-[50%]` даёт крайним карточкам доехать до середины: без него
          // первая и последняя упирались бы в край и никогда не оказались бы
          // в фокусе ленты.
          className="birthday-track flex snap-x snap-mandatory gap-4 overflow-x-auto px-[50%] py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((slide, index) => (
            <li
              key={slide === null ? 'today' : slide.account.id}
              ref={index === focusIndex ? focusRef : undefined}
              className="birthday-slide w-52 shrink-0 snap-center"
            >
              {slide === null ? (
                <NoBirthdayTodayCard today={todayLabel} />
              ) : (
                <BirthdayCard
                  event={slide}
                  onSelect={() => setViewing(slide.account)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <AccountDetailsDialog
        account={viewing}
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) setViewing(null)
        }}
      />
    </section>
  )
}
