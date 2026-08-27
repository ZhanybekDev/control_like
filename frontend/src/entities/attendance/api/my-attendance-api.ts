import { apiGet, apiPost, apiUpload } from '@/shared/api'
import type { MyDay, MyDayAction } from '../model/types'

// Свой рабочий день на сайте. Отдельный путь от Mini App (`pages/checkin`):
// там личность подтверждает подпись Telegram, здесь — обычная сессия.
export const myAttendanceApi = {
  state: (signal?: AbortSignal): Promise<MyDay> =>
    apiGet<MyDay>('/attendance/me', { signal }),
  // Кадр уходит multipart: Content-Type проставляет браузер вместе с границей.
  // Геопозицию не собираем.
  checkin: (photo: Blob): Promise<MyDayAction> => {
    const form = new FormData()
    form.append('photo', photo, 'checkin.jpg')
    return apiUpload<MyDayAction>('/attendance/me/checkin', form)
  },
  // Один маршрут на два действия — завершить день и дописать КПД к смене,
  // закрытой автоматически: для сотрудника это одно «оставить КПД», а какая
  // смена его ждёт, знает сервер.
  // Завершение дня из веба несёт документ редактора: разметку набирают только
  // здесь. Поле `report` остаётся текстом ради Telegram — там разметки нет.
  checkout: (doc: string): Promise<MyDayAction> =>
    apiPost<MyDayAction>('/attendance/me/checkout', {
      report: '',
      doc: JSON.parse(doc) as unknown,
    })
}
