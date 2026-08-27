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
