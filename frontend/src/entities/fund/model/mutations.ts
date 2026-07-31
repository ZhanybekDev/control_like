import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fundApi } from '../api/fund-api'
import { fundKeys } from './queries'
import type { FundSetting, UpdateFundSettingPayload } from './types'

export function useUpdateFundSetting() {
  const qc = useQueryClient()
  return useMutation<FundSetting, Error, UpdateFundSettingPayload>({
    mutationFn: ({ pssiName, amount }) =>
      fundApi.updateSetting(pssiName, amount),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}

export function useUploadFundQr() {
  const qc = useQueryClient()
  return useMutation<void, Error, { pssiName: string; file: File }>({
    mutationFn: ({ pssiName, file }) => fundApi.uploadQr(pssiName, file),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}

export function useRemoveFundQr() {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (pssiName) => fundApi.removeQr(pssiName),
    onSuccess: () => qc.invalidateQueries({ queryKey: fundKeys.settings() }),
  })
}
