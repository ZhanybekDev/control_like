import { useMutation, useQueryClient } from '@tanstack/react-query'
import { myAttendanceApi } from '../api/my-attendance-api'
import { myDayKeys } from './queries'
import type { MyDayAction } from './types'

// Ответ мутации сам несёт новое состояние дня, но кэш всё равно сбрасывается:
// тот же день мог измениться из Telegram, пока страница была открыта.
export function useCheckin() {
  const qc = useQueryClient()
  return useMutation<MyDayAction, Error, Blob>({
    mutationFn: (photo) => myAttendanceApi.checkin(photo),
    onSuccess: () => qc.invalidateQueries({ queryKey: myDayKeys.all }),
  })
}

export function useCheckout() {
  const qc = useQueryClient()
  return useMutation<MyDayAction, Error, string>({
    mutationFn: (report) => myAttendanceApi.checkout(report),
    onSuccess: () => qc.invalidateQueries({ queryKey: myDayKeys.all }),
  })
}
