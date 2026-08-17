import { apiDelete, apiPatch } from '@/shared/api'
import type { ShiftRow } from './activity-api'

export interface ShiftEditPayload {
  /** ISO-строки: часовой пояс уезжает вместе со значением, и сервер не угадывает. */
  checkinAt: string
  checkoutAt: string | null
  report: string | null
}

export function editShift(shiftId: number, payload: ShiftEditPayload): Promise<ShiftRow> {
  return apiPatch<ShiftRow>(`/attendance/activity/shift/${shiftId}`, payload)
}

export function deleteShift(shiftId: number): Promise<void> {
  return apiDelete(`/attendance/activity/shift/${shiftId}`)
}
