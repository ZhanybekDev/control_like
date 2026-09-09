import { useMutation, useQueryClient } from '@tanstack/react-query'
import { myKpdApi } from '../api/my-kpd-api'
import { myKpdKeys } from './queries'
import type { MyDay, SaveKpdInput } from './types'

/**
 * Ответ мутации сам несёт новое состояние дня, но кэш всё равно сбрасывается:
 * тот же день мог измениться из Telegram, пока страница была открыта.
 *
 * Список своих дней тоже: написанный КПД меняет отметку в календаре месяца, и
 * без сброса он остался бы там пропущенным до перезагрузки страницы.
 */
export function useSaveMyKpd() {
  const qc = useQueryClient()
  return useMutation<MyDay, Error, SaveKpdInput>({
    mutationFn: (input) => myKpdApi.save(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: myKpdKeys.all })
      void qc.invalidateQueries({ queryKey: ['my-kpd'] })
    },
  })
}
