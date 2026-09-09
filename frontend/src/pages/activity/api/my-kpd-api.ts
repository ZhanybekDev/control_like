import { apiGet, apiPut } from '@/shared/api'

/** Состояние своего дня: КПД написан или нет. */
export type MyDayState = 'reported' | 'missing'

export interface MyDaySlot {
  date: string
  state: MyDayState
  isWeekend: boolean
}

export interface MyDay {
  day: string
  report: string | null
  reportFormat: 'text' | 'doc'
  editedByAdmin: boolean
}

// Ни один из маршрутов не принимает идентификатор сотрудника: аккаунт сервер
// берёт из куки. Подделать нечего — чужой КПД не запросить в принципе.
export function fetchMyDays(month: string): Promise<{ days: MyDaySlot[] }> {
  return apiGet<{ days: MyDaySlot[] }>(`/kpd/me/days?month=${month}`)
}

export function fetchMyDay(day: string): Promise<MyDay> {
  return apiGet<MyDay>(`/kpd/me/day?day=${day}`)
}

/** Веб всегда шлёт документ редактора: разметку набирают только здесь. */
export function saveMyReport(day: string, doc: string): Promise<MyDay> {
  return apiPut<MyDay>('/kpd/me/report', {
    day,
    doc: JSON.parse(doc) as unknown,
  })
}
