import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fundApi } from '../api/fund-api'
import { fundKeys } from './queries'
import type { FundNotifyOutcome, FundSetting } from './types'

export function useUpdateFundSetting() {
  const qc = useQueryClient()
  return useMutation<FundSetting, Error, number>({
    mutationFn: (amount) => fundApi.updateSettings(amount),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}

export function useUploadFundQr() {
  const qc = useQueryClient()
  return useMutation<void, Error, File>({
    mutationFn: (file) => fundApi.uploadQr(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}

// Инвалидация не нужна: рассылка не меняет ни настройки, ни список взносов —
// она только отправляет сообщения тем, кто ещё не заплатил.
export function useSendFundNotification() {
  return useMutation<FundNotifyOutcome, Error, void>({
    mutationFn: () => fundApi.notify(),
  })
}

export function useRemoveFundQr() {
  const qc = useQueryClient()
  return useMutation<void, Error, void>({
    mutationFn: () => fundApi.removeQr(),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}
