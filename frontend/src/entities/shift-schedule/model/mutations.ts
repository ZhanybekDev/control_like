import { useMutation, useQueryClient } from '@tanstack/react-query'
import { shiftSchedulesApi } from '../api/shift-schedules-api'
import { shiftScheduleKeys } from './queries'
import type { ShiftSchedule, ShiftSchedulePayload } from './types'

export function useSaveShiftSchedule() {
  const qc = useQueryClient()
  return useMutation<
    ShiftSchedule,
    Error,
    { subdivision: string; payload: ShiftSchedulePayload }
  >({
    mutationFn: ({ subdivision, payload }) => shiftSchedulesApi.save(subdivision, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: shiftScheduleKeys.all }),
  })
}

export function useDeleteShiftSchedule() {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (subdivision) => shiftSchedulesApi.remove(subdivision),
    onSuccess: () => qc.invalidateQueries({ queryKey: shiftScheduleKeys.all }),
  })
}
