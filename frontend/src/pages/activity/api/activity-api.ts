import { apiGet } from '@/shared/api'

export interface ActivityRow {
  accountId: number
  fullName: string
  pssiName: string
  /** Привязан ли Telegram: без него сотрудник не получит напоминания. */
  linked: boolean
  /** Дней с написанным КПД за месяц. */
  reports: number
  tasksAccepted: number
  tasksTotal: number
  proposals: number
}

export interface ReportRow {
  id: number
  /** День, за который написан КПД, как `ГГГГ-ММ-ДД`. */
  date: string
  report: string
  reportFormat: 'text' | 'doc'
  /** Правил администратор: текст не авторский. */
  editedByAdmin: boolean
  /** Отчёт без разметки: администратор правит текст, а не документ. */
  reportPlain: string
}

export interface EmployeeCard {
  accountId: number
  fullName: string
  month: string
  reports: ReportRow[]
  tasks: { id: number; title: string; status: string; createdAt: string }[]
  proposals: { id: number; description: string; status: string; createdAt: string }[]
}

export interface ActivitySummary {
  month: string
  rows: ActivityRow[]
}

export function fetchActivity(month: string): Promise<ActivitySummary> {
  return apiGet<ActivitySummary>(`/kpd/activity?month=${month}`)
}

export function fetchEmployeeCard(accountId: number, month: string): Promise<EmployeeCard> {
  return apiGet<EmployeeCard>(`/kpd/activity/employee/${accountId}?month=${month}`)
}

export function activityCsvUrl(month: string): string {
  return `/kpd/activity/export.csv?month=${month}`
}

/** Запись ленты: чей это КПД и что в нём написано. */
export interface DayEntry {
  reportId: number
  accountId: number
  fullName: string
  pssiName: string
  report: string
  reportFormat: 'text' | 'doc'
  editedByAdmin: boolean
}

export interface DayPerson {
  accountId: number
  fullName: string
  pssiName: string
}

export interface DayReport {
  day: string
  entries: DayEntry[]
  /**
   * КПД за день нет. `writesKpd` отделяет норму от недоработки — от роли
   * водителя отчёта не ждут, — а `linked` отделяет дисциплину от техники: без
   * привязанного Telegram человек не получит и напоминания.
   */
  missing: (DayPerson & { writesKpd: boolean; linked: boolean })[]
}

export interface DaySlot {
  date: string
  reports: number
  /** Сколько обязанных людей КПД за этот день не написали. */
  missing: number
  isWeekend: boolean
}

export function fetchDayReport(day: string): Promise<DayReport> {
  return apiGet<DayReport>(`/kpd/activity/day?day=${day}`)
}

export function fetchMonthDays(month: string): Promise<{ days: DaySlot[] }> {
  return apiGet<{ days: DaySlot[] }>(`/kpd/activity/days?month=${month}`)
}
