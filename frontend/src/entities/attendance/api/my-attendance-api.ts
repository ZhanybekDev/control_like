import { apiGet, apiPost } from '@/shared/api'
import type { MyDay, MyDayAction } from '../model/types'

// Свой рабочий день на сайте. Отдельный путь от Mini App (`pages/checkin`):
// там личность подтверждает подпись Telegram, здесь — обычная сессия.
export const myAttendanceApi = {
  state: (signal?: AbortSignal): Promise<MyDay> =>
    apiGet<MyDay>('/attendance/me', { signal }),
  // Тела нет: съёмку убрали, геопозицию не собираем.
  checkin: (): Promise<MyDayAction> =>
    apiPost<MyDayAction>('/attendance/me/checkin', {}),
  // Один маршрут на два действия — завершить день и дописать КПД к смене,
  // закрытой автоматически: для сотрудника это одно «оставить КПД», а какая
  // смена его ждёт, знает сервер.
  checkout: (report: string): Promise<MyDayAction> =>
    apiPost<MyDayAction>('/attendance/me/checkout', { report }),
}
