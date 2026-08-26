import { useQuery } from '@tanstack/react-query'
import { myAttendanceApi } from '../api/my-attendance-api'

export const myDayKeys = {
  all: ['attendance', 'me'] as const,
}

export function useMyDay() {
  return useQuery({
    queryKey: myDayKeys.all,
    queryFn: ({ signal }) => myAttendanceApi.state(signal),
  })
}
