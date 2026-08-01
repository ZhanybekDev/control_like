import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fundApi } from '../api/fund-api'
import { fundKeys } from './queries'
import type { FundSetting } from './types'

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

export function useRemoveFundQr() {
  const qc = useQueryClient()
  return useMutation<void, Error, void>({
    mutationFn: () => fundApi.removeQr(),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}
