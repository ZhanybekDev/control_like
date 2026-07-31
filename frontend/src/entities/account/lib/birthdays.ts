import { APP_TIME_ZONE, BIRTH_DATE_REGEX } from '@/shared/lib'
import type { Account } from '../model/types'

const MS_PER_DAY = 86_400_000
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

export interface BirthdayEvent {
  account: Account
  // День показа в сетке, 'MM-DD'. Для 29 февраля в невисокосный год — '02-28'.
  monthDay: string
  // Исходная дата из БД, как есть — в диалоге подробностей показывается она.
  birthDate: string
  turningAge: number
}

export interface UpcomingBirthday extends BirthdayEvent {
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

// Аккаунт попадает в календарь, только если он активен и дата пригодна.
// Непригодна — битая строка либо год из будущего: поле заполняется через
// <input type="date">, где опечатка в годе даёт «исполняется −24».
function usableBirthDate(
  account: Account,
  today: CalendarDate,
): UsableBirthDate | null {
  if (!account.isActive || account.birthDate === null) return null

  const parsed = parseBirthDate(account.birthDate)
  if (!parsed || parsed.year > today.year) return null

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
function compareAccounts(a: Account, b: Account): number {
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
  accounts: Account[],
  year: number,
  today: CalendarDate,
): Map<string, BirthdayEvent[]> {
  const byDay = new Map<string, BirthdayEvent[]>()

  for (const account of accounts) {
    const birth = usableBirthDate(account, today)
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

// Ближайшие дни рождения, начиная с сегодняшнего. Список продолжается в
// следующий год, поэтому в конце декабря показываются январские.
export function upcomingBirthdays(
  accounts: Account[],
  today: CalendarDate,
  limit: number,
): UpcomingBirthday[] {
  const todayDays = toUtcDays(today)
  const events: UpcomingBirthday[] = []

  for (const account of accounts) {
    const birth = usableBirthDate(account, today)
    if (birth === null) continue

    let year = today.year
    let occurrence: CalendarDate = {
      year,
      month: birth.month,
      day: displayDay(birth, year),
    }
    if (toUtcDays(occurrence) < todayDays) {
      year += 1
      occurrence = { year, month: birth.month, day: displayDay(birth, year) }
    }

    events.push({
      account,
      monthDay: monthDayKey(occurrence.month, occurrence.day),
      birthDate: birth.iso,
      // Возраст — от года наступления, а не от текущего: 30 декабря январские
      // дни рождения принадлежат уже следующему году.
      turningAge: year - birth.year,
      daysUntil: toUtcDays(occurrence) - todayDays,
    })
  }

  events.sort((a, b) =>
    a.daysUntil !== b.daysUntil
      ? a.daysUntil - b.daysUntil
      : compareAccounts(a.account, b.account),
  )

  return events.slice(0, limit)
}

// Сколько активных сотрудников не имеют пригодной даты рождения — пустой или
// испорченной. Битые значения попадают сюда, а не пропадают бесследно.
export function accountsMissingBirthDate(
  accounts: Account[],
  today: CalendarDate,
): number {
  return accounts.filter(
    (account) => account.isActive && usableBirthDate(account, today) === null,
  ).length
}

// Для вида «Год»: количество дней рождения в каждом месяце, индекс 0 = январь.
export function birthdayCountsByMonth(
  accounts: Account[],
  year: number,
  today: CalendarDate,
): number[] {
  const counts = new Array<number>(MONTHS_IN_YEAR).fill(0)

  for (const [key, events] of birthdaysByDay(accounts, year, today)) {
    counts[Number(key.slice(0, 2)) - 1] += events.length
  }

  return counts
}

// Для вида «Год»: дни месяца, на которые приходятся события — точки мини-сетки.
export function birthdayDaysByMonth(
  accounts: Account[],
  year: number,
  today: CalendarDate,
): Set<number>[] {
  const days = Array.from({ length: MONTHS_IN_YEAR }, () => new Set<number>())

  for (const key of birthdaysByDay(accounts, year, today).keys()) {
    days[Number(key.slice(0, 2)) - 1].add(Number(key.slice(3)))
  }

  return days
}
