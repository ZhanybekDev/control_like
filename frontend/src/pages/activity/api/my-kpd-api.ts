import { apiGet, apiPut } from '@/shared/api'

/** Состояние своего дня: сдан КПД, отметился без КПД, не отмечался. */
export type MyDayState = 'reported' | 'no_report' | 'absent'

export interface MyDaySlot {
  date: string
  state: MyDayState
  isWeekend: boolean
}

export interface MyShiftView {
  checkinTime: string
  checkoutTime: string | null
  duration: string | null
  isOpen: boolean
  flags: string[]
  flagsTitle: string
  report: string | null
  reportFormat: 'text' | 'doc'
}

export interface MyDay {
  day: string
  shift: MyShiftView | null
}

// Ни один из маршрутов не принимает идентификатор сотрудника: аккаунт сервер
// берёт из куки. Подделать нечего — чужой КПД не запросить в принципе.
export function fetchMyDays(month: string): Promise<{ days: MyDaySlot[] }> {
  return apiGet<{ days: MyDaySlot[] }>(`/attendance/me/days?month=${month}`)
}

export function fetchMyDay(day: string): Promise<MyDay> {
  return apiGet<MyDay>(`/attendance/me/day?day=${day}`)
}

/** Веб всегда шлёт документ редактора: разметку набирают только здесь. */
export function saveMyReport(day: string, doc: string): Promise<MyDay> {
  return apiPut<MyDay>('/attendance/me/report', {
    day,
    doc: JSON.parse(doc) as unknown,
  })
}
