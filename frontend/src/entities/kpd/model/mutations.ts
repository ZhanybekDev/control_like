import { useMutation, useQueryClient } from '@tanstack/react-query'
import { myKpdApi } from '../api/my-kpd-api'
import { myKpdKeys } from './queries'
import type { MyDay, SaveKpdInput } from './types'

/**
 * Ответ мутации сам несёт новое состояние дня, но кэш всё равно сбрасывается:
 * тот же день мог измениться из Telegram, пока страница была открыта.
 *
 * Сбрасывается всё своё разом — сегодня, дни месяца, открытый день: написанный
 * КПД меняет отметку в списке месяца и на Главной, и без сброса он остался бы
 * там пропущенным до перезагрузки.
 */
export function useSaveMyKpd() {
  const qc = useQueryClient()
  return useMutation<MyDay, Error, SaveKpdInput>({
    mutationFn: (input) => myKpdApi.save(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: myKpdKeys.all })
    },
  })
}
