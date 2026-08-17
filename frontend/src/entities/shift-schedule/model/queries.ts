import { useQuery } from '@tanstack/react-query'
import { shiftSchedulesApi } from '../api/shift-schedules-api'

export const shiftScheduleKeys = {
  all: ['shift-schedules'] as const,
}

export function useShiftSchedules() {
  return useQuery({
    queryKey: shiftScheduleKeys.all,
    queryFn: ({ signal }) => shiftSchedulesApi.list(signal),
  })
}
