import { apiGet, apiPut } from '@/shared/api'
import type { MyDay, MyDaySlot, SaveKpdInput } from '../model/types'

// Оборвавшаяся мобильная связь не даёт ни ответа, ни ошибки: без срока
// «Сохранить» крутился бы вечно, и человек не знал бы, записан ли КПД.
const SAVE_TIMEOUT_MS = 15_000

// Свой КПД — на сайте и в Mini App, одна и та же сессия-кука. Ни один маршрут
// не принимает идентификатор сотрудника: аккаунт сервер берёт из куки, и чужой
// КПД не запросить в принципе.
export const myKpdApi = {
  today: (signal?: AbortSignal): Promise<MyDay> =>
    apiGet<MyDay>('/kpd/me', { signal }),
  days: (month: string, signal?: AbortSignal): Promise<{ days: MyDaySlot[] }> =>
    apiGet<{ days: MyDaySlot[] }>(`/kpd/me/days?month=${month}`, { signal }),
  day: (day: string, signal?: AbortSignal): Promise<MyDay> =>
    apiGet<MyDay>(`/kpd/me/day?day=${day}`, { signal }),
  // `PUT`, а не `POST`: запись за день одна, и повтор приводит к тому же
  // состоянию. Поле `report` серверу нужно только ради Telegram — там разметки
  // нет, а отсюда всегда уходит документ редактора.
  save: ({ day, doc }: SaveKpdInput): Promise<MyDay> =>
    apiPut<MyDay>(
      '/kpd/me/report',
      { day, doc: JSON.parse(doc) as unknown },
      { signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) },
    ),
}
