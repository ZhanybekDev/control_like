import { apiDelete, apiGet, apiPut } from '@/shared/api'
import type { ShiftSchedule, ShiftSchedulePayload } from '../model/types'

const BASE = '/attendance/activity/schedules'

export const shiftSchedulesApi = {
  list: (signal?: AbortSignal) => apiGet<ShiftSchedule[]>(BASE, { signal }),
  // PUT по названию подразделения: строка либо создаётся, либо обновляется — у графика
  // нет своей личности помимо подразделения.
  save: (subdivision: string, payload: ShiftSchedulePayload) =>
    apiPut<ShiftSchedule>(`${BASE}/${encodeURIComponent(subdivision)}`, payload),
  remove: (subdivision: string) => apiDelete(`${BASE}/${encodeURIComponent(subdivision)}`),
}
