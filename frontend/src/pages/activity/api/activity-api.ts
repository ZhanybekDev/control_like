import { apiGet } from '@/shared/api'

export interface SubdivisionInfo {
  /** Фактическое подразделение на дату/конец периода. */
  pssiName: string
  /** Родное подразделение. Старые ответы содержат только pssiName. */
  homePssiName?: string
  /** Командировка в выбранный день/месяц. Старые ответы этого поля не содержат. */
  secondedTo?: string | null
}

export interface ActivityRow extends SubdivisionInfo {
  accountId: number
  fullName: string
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
export interface DayEntry extends DayPerson {
  reportId: number
  report: string
  reportFormat: 'text' | 'doc'
  editedByAdmin: boolean
}

export interface DayPerson extends SubdivisionInfo {
  accountId: number
  fullName: string
}

export interface DayReport {
  day: string
  entries: DayEntry[]
  /**
   * Кто обязан сдавать КПД и за этот день его не сдал; освобождённых по роли
   * сервер сюда не кладёт. `linked` — привязан ли Telegram: без него не дойдёт
   * и напоминание.
   */
  missing: (DayPerson & { linked: boolean })[]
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
