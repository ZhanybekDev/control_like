import { apiDelete, apiGet, apiPatch, apiUpload } from '@/shared/api'
import type { FundContribution, FundSetting } from '../model/types'

export const fundApi = {
  // Админу приходят все подразделения, остальным — только своё.
  listSettings: (signal?: AbortSignal): Promise<FundSetting[]> =>
    apiGet<FundSetting[]>('/fund/settings', { signal }),
  updateSetting: (pssiName: string, amount: number): Promise<FundSetting> =>
    apiPatch<FundSetting>(`/fund/settings/${encodeURIComponent(pssiName)}`, {
      amount,
    }),
  uploadQr: (pssiName: string, file: File): Promise<void> => {
    const form = new FormData()
    form.append('file', file)
    return apiUpload<void>(
      `/fund/settings/${encodeURIComponent(pssiName)}/qr`,
      form,
    )
  },
  removeQr: (pssiName: string): Promise<void> =>
    apiDelete(`/fund/settings/${encodeURIComponent(pssiName)}/qr`),
  // Подразделение определяет сервер по вызывающему — клиент его не выбирает.
  listContributions: (
    period: string,
    signal?: AbortSignal,
  ): Promise<FundContribution[]> =>
    apiGet<FundContribution[]>(
      `/fund/contributions?period=${encodeURIComponent(period)}`,
      { signal },
    ),
}
