import { apiGet, apiPut } from '@/shared/api'
import type { MyDay, SaveKpdInput } from '../model/types'

// Свой КПД на сайте. Отдельный путь от Mini App (`pages/kpd`): там личность
// подтверждает подпись Telegram, здесь — обычная сессия.
export const myKpdApi = {
  today: (signal?: AbortSignal): Promise<MyDay> =>
    apiGet<MyDay>('/kpd/me', { signal }),
  // `PUT`, а не `POST`: запись за день одна, и повтор приводит к тому же
  // состоянию. Поле `report` серверу нужно только ради Telegram — там разметки
  // нет, а из веба всегда уходит документ редактора.
  save: ({ day, doc }: SaveKpdInput): Promise<MyDay> =>
    apiPut<MyDay>('/kpd/me/report', {
      day,
      doc: JSON.parse(doc) as unknown,
    }),
}
