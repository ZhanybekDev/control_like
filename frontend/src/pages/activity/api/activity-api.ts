import { apiGet } from '@/shared/api'

export interface ActivityRow {
  accountId: number
  fullName: string
  pssiName: string
  /** Привязан ли Telegram: без него сотрудник не может отметиться в принципе. */
  linked: boolean
  shifts: number
  hours: number
  late: number
  flagged: number
  /** Смен с написанным отчётом — «пишет КПД или нет». */
  reports: number
  tasksAccepted: number
  tasksTotal: number
  proposals: number
}

export interface ShiftRow {
  id: number
  date: string
  checkinTime: string
  checkoutTime: string | null
  duration: string | null
  isOpen: boolean
  flags: string[]
  flagsTitle: string
  report: string | null
  reportFormat: 'text' | 'doc'
  /** Отчёт без разметки: администратор правит текст, а не документ. */
  reportPlain: string | null
}

export interface EmployeeCard {
  accountId: number
  fullName: string
  month: string
  hours: number
  shifts: ShiftRow[]
  tasks: { id: number; title: string; status: string; createdAt: string }[]
  proposals: { id: number; description: string; status: string; createdAt: string }[]
}

export interface ActivitySummary {
  month: string
  rows: ActivityRow[]
}

export function fetchActivity(month: string): Promise<ActivitySummary> {
  return apiGet<ActivitySummary>(`/attendance/activity?month=${month}`)
}

export function fetchEmployeeCard(accountId: number, month: string): Promise<EmployeeCard> {
  return apiGet<EmployeeCard>(`/attendance/activity/employee/${accountId}?month=${month}`)
}

export function activityCsvUrl(month: string): string {
  return `/attendance/activity/export.csv?month=${month}`
}

export function shiftPhotoUrl(shiftId: number): string {
  return `/attendance/activity/photo/${shiftId}`
}

/** Запись ленты: сданный КПД вместе с обстоятельствами дня. */
export interface DayEntry {
  shiftId: number
  accountId: number
  fullName: string
  pssiName: string
  checkinTime: string
  checkoutTime: string | null
  duration: string | null
  isOpen: boolean
  flags: string[]
  flagsTitle: string
  report: string
  reportFormat: 'text' | 'doc'
}

export interface DayPerson {
  accountId: number
  fullName: string
  pssiName: string
}

/**
 * Отметившийся без КПД.
 *
 * Время здесь единственное, что известно про его день: отчёта, из которого обычно
 * видно приход и уход, ещё нет.
 */
export interface DayWithoutReport extends DayPerson {
  // Смена есть — значит есть и кадр прихода, обложка карточки.
  shiftId: number
  // Роль этого человека КПД не сдаёт: пустая карточка у него — норма, и лента
  // обязана сказать об этом, иначе руководитель прочтёт молчание как прогул.
  writesKpd: boolean
  checkinTime: string
  checkoutTime: string | null
  duration: string | null
  isOpen: boolean
  flags: string[]
  flagsTitle: string
}

export interface DayReport {
  day: string
  entries: DayEntry[]
  /** Отметились, КПД нет. `isOpen` — смена ещё идёт, отчёт впереди. */
  withoutReport: DayWithoutReport[]
  /** Смены нет вовсе. `linked` отделяет дисциплину от техники. */
  absent: (DayPerson & { linked: boolean })[]
}

export interface DaySlot {
  date: string
  reports: number
  checkins: number
  absent: number
  isWeekend: boolean
}

export function fetchDayReport(day: string): Promise<DayReport> {
  return apiGet<DayReport>(`/attendance/activity/day?day=${day}`)
}

export function fetchMonthDays(month: string): Promise<{ days: DaySlot[] }> {
  return apiGet<{ days: DaySlot[] }>(`/attendance/activity/days?month=${month}`)
}
