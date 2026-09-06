import { APP_TIME_ZONE, BIRTH_DATE_REGEX } from '@/shared/lib'
import type { DirectoryEntry } from '../model/types'
import { relatedSubdivisionsOf } from './secondment'

const MS_PER_DAY = 86_400_000
// Насколько далеко назад лента показывает уже прошедшие дни рождения. Всё, что
// старше, показывается как следующее наступление — иначе в декабре январские
// дни рождения читались бы как «330 дней назад» вместо «через 20 дней».
const TIMELINE_PAST_DAYS = 60
const MONTHS_IN_YEAR = 12
const FEBRUARY = 2
const LEAP_DAY = 29
const LEAP_DAY_FALLBACK = 28

// Календарная дата без времени и без зоны — то, чем оперирует календарь.
// Месяц человеческий: 1–12, а не 0–11 как у Date.
export interface CalendarDate {
  year: number
  month: number
  day: number
}

// Чей это календарь: сегодняшняя дата и ПССИ смотрящего. Пара всегда ходит
// вместе, поэтому передаётся одним объектом, а не двумя параметрами подряд.
export interface CalendarScope {
  today: CalendarDate
  // Календарь замкнут на своё подразделение: сотрудник видит дни рождения
  // только коллег по своему ПССИ.
  pssiName: string
}

export interface BirthdayEvent {
  account: DirectoryEntry
  // День показа в сетке, 'MM-DD'. Для 29 февраля в невисокосный год — '02-28'.
  monthDay: string
  // Исходная дата из БД, как есть — в диалоге подробностей показывается она.
  birthDate: string
  turningAge: number
}

// Событие ленты: у каждого сотрудника ровно одно ближайшее к сегодняшнему дню
// наступление дня рождения.
export interface TimelineBirthday extends BirthdayEvent {
  // Дата наступления, которую показывает карточка.
  date: CalendarDate
  // Знаковая разница с сегодня: отрицательная — уже прошёл, 0 — сегодня.
  daysUntil: number
}

export interface MonthBirthday extends BirthdayEvent {
  // День месяца показа (для 29 февраля в невисокосный год — 28).
  day: number
  // Знаковая разница с сегодняшним днём: отрицательная — дата уже прошла,
  // 0 — сегодня. Панель решает, показывать ли относительную подпись.
  daysUntil: number
}

interface UsableBirthDate {
  iso: string
  year: number
  month: number
  day: number
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function monthDayKey(month: number, day: number): string {
  return `${pad2(month)}-${pad2(day)}`
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

// Разбор строго через split. `new Date('1990-06-15')` трактуется движком как
// UTC-полночь, и западнее UTC .getDate() отдаёт предыдущий день — самый частый
// баг календарей дней рождения.
function parseBirthDate(iso: string): UsableBirthDate | null {
  if (!BIRTH_DATE_REGEX.test(iso)) return null

  const [year, month, day] = iso.split('-').map(Number)
  // Round-trip отсеивает синтаксически верные, но несуществующие даты: JS
  // молча переполняет 30 февраля в 1–2 марта вместо ошибки.
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return { iso, year, month, day }
}

// Аккаунт попадает в календарь, только если он работает в том же ПССИ, что и
// смотрящий, активен и дата пригодна.
//
// «Тот же» — по любому из двух подразделений: откомандированного видят и дома,
// и там, куда он уехал. Иначе человек на полгода исчезал бы из календаря
// родного района, где его знают дольше всех.
// Непригодная дата — битая строка либо год из будущего: поле заполняется через
// <input type="date">, где опечатка в годе даёт «исполняется −24».
function usableBirthDate(
  account: DirectoryEntry,
  scope: CalendarScope,
): UsableBirthDate | null {
  if (
    !relatedSubdivisionsOf(account.pssiName, account.secondedTo).includes(
      scope.pssiName,
    )
  ) {
    return null
  }
  if (!account.isActive || account.birthDate === null) return null

  const parsed = parseBirthDate(account.birthDate)
  if (!parsed || parsed.year > scope.today.year) return null

  return parsed
}

// В невисокосный год 29 февраля показывается 28-го: прятать человека три года
// из четырёх — хуже, чем сдвинуть на день.
function displayDay(birth: UsableBirthDate, year: number): number {
  if (birth.month === FEBRUARY && birth.day === LEAP_DAY && !isLeapYear(year)) {
    return LEAP_DAY_FALLBACK
  }
  return birth.day
}

function toUtcDays(date: CalendarDate): number {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / MS_PER_DAY)
}

// Стабильный порядок внутри одного дня, чтобы список не «прыгал» между
// перерисовками. Аккаунты без ФИО — в конец.
function compareAccounts(a: DirectoryEntry, b: DirectoryEntry): number {
  if (a.fullName !== null && b.fullName !== null) {
    const byName = a.fullName.localeCompare(b.fullName, 'ru')
    if (byName !== 0) return byName
  } else if (a.fullName !== null) {
    return -1
  } else if (b.fullName !== null) {
    return 1
  }
  return a.id - b.id
}

// Сегодняшняя дата в зоне приложения, а не в зоне браузера: пользователь вне
// Бишкека иначе увидит подсвеченным не тот день. Момент времени приходит
// аргументом — системные часы внутри не читаются, поэтому функция чистая.
export function todayInAppZone(now: Date): CalendarDate {
  // 'en-CA' форматирует как YYYY-MM-DD — разбирается тем же split.
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number)

  return { year, month, day }
}

// Сколько лет исполняется в указанном году. Бросает на некорректной дате:
// молча вернуть число значило бы спрятать испорченные данные.
export function turningAge(birthDate: string, year: number): number {
  const parsed = parseBirthDate(birthDate)
  if (parsed === null) {
    throw new Error(`turningAge: "${birthDate}" is not a valid ISO birth date`)
  }
  return year - parsed.year
}

// События года, разложенные по дням ('MM-DD' → люди). `today` нужен только для
// отсечки дат из будущего.
export function birthdaysByDay(
  accounts: DirectoryEntry[],
  year: number,
  scope: CalendarScope,
): Map<string, BirthdayEvent[]> {
  const byDay = new Map<string, BirthdayEvent[]>()

  for (const account of accounts) {
    const birth = usableBirthDate(account, scope)
    if (birth === null) continue

    const key = monthDayKey(birth.month, displayDay(birth, year))
    const event: BirthdayEvent = {
      account,
      monthDay: key,
      birthDate: birth.iso,
      turningAge: year - birth.year,
    }

    const bucket = byDay.get(key)
    if (bucket === undefined) byDay.set(key, [event])
    else bucket.push(event)
  }

  for (const bucket of byDay.values()) {
    bucket.sort((a, b) => compareAccounts(a.account, b.account))
  }

  return byDay
}

// Дни рождения одного месяца, по возрастанию числа — список рядом с сеткой.
// Возраст считается от года этого месяца, поэтому при листании назад и вперёд
// показывается возраст, который человеку исполняется именно в том году.
export function monthBirthdays(
  accounts: DirectoryEntry[],
  year: number,
  month: number,
  scope: CalendarScope,
): MonthBirthday[] {
  const todayDays = toUtcDays(scope.today)
  const result: MonthBirthday[] = []

  for (const [key, events] of birthdaysByDay(accounts, year, scope)) {
    if (Number(key.slice(0, 2)) !== month) continue

    const day = Number(key.slice(3))
    const daysUntil = toUtcDays({ year, month, day }) - todayDays
    for (const event of events) {
      result.push({ ...event, day, daysUntil })
    }
  }

  result.sort((a, b) =>
    a.day !== b.day ? a.day - b.day : compareAccounts(a.account, b.account),
  )

  return result
}

// Для вида «Год»: количество дней рождения в каждом месяце, индекс 0 = январь.
export function birthdayCountsByMonth(
  accounts: DirectoryEntry[],
  year: number,
  scope: CalendarScope,
): number[] {
  const counts = new Array<number>(MONTHS_IN_YEAR).fill(0)

  for (const [key, events] of birthdaysByDay(accounts, year, scope)) {
    counts[Number(key.slice(0, 2)) - 1] += events.length
  }

  return counts
}

// Для вида «Год»: дни месяца, на которые приходятся события — точки мини-сетки.
export function birthdayDaysByMonth(
  accounts: DirectoryEntry[],
  year: number,
  scope: CalendarScope,
): Set<number>[] {
  const days = Array.from({ length: MONTHS_IN_YEAR }, () => new Set<number>())

  for (const key of birthdaysByDay(accounts, year, scope).keys()) {
    days[Number(key.slice(0, 2)) - 1].add(Number(key.slice(3)))
  }

  return days
}

// Лента дней рождения вокруг сегодняшнего дня: недавно прошедшие, сегодняшние,
// затем предстоящие — по одному событию на человека, по возрастанию `daysUntil`.
// Для тех, чей день рождения в этом году прошёл давно, берётся наступление в
// следующем году, поэтому лента непрерывна в любой день года.
export function birthdayTimeline(
  accounts: DirectoryEntry[],
  scope: CalendarScope,
): TimelineBirthday[] {
  const todayDays = toUtcDays(scope.today)
  const result: TimelineBirthday[] = []

  for (const account of accounts) {
    const birth = usableBirthDate(account, scope)
    if (birth === null) continue

    let year = scope.today.year
    let day = displayDay(birth, year)
    let daysUntil = toUtcDays({ year, month: birth.month, day }) - todayDays

    if (daysUntil < -TIMELINE_PAST_DAYS) {
      year += 1
      day = displayDay(birth, year)
      daysUntil = toUtcDays({ year, month: birth.month, day }) - todayDays
    }

    result.push({
      account,
      monthDay: monthDayKey(birth.month, day),
      birthDate: birth.iso,
      turningAge: year - birth.year,
      date: { year, month: birth.month, day },
      daysUntil,
    })
  }

  result.sort((a, b) =>
    a.daysUntil !== b.daysUntil
      ? a.daysUntil - b.daysUntil
      : compareAccounts(a.account, b.account),
  )

  return result
}
