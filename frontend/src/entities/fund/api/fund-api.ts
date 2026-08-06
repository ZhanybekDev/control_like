import { apiDelete, apiGet, apiPatch, apiPost, apiUpload } from '@/shared/api'
import type {
  FundContribution,
  FundNotifyOutcome,
  FundSetting,
} from '../model/types'

// Весь сбор администрируется с admin-only дашборда мониторинга, поэтому и
// чтение, и изменение здесь доступны только администраторам.
export const fundApi = {
  // null, пока администратор не задал сумму.
  getSettings: (signal?: AbortSignal): Promise<FundSetting | null> =>
    apiGet<FundSetting | null>('/fund/settings', { signal }),
  updateSettings: (amount: number): Promise<FundSetting> =>
    apiPatch<FundSetting>('/fund/settings', { amount }),
  uploadQr: (file: File): Promise<void> => {
    const form = new FormData()
    form.append('file', file)
    return apiUpload<void>('/fund/settings/qr', form)
  },
  removeQr: (): Promise<void> => apiDelete('/fund/settings/qr'),
  // Рассылает объявление тем, кто ещё не скинулся за текущий период.
  notify: (): Promise<FundNotifyOutcome> =>
    apiPost<FundNotifyOutcome>('/fund/notify', {}),
  listContributions: (
    period: string,
    signal?: AbortSignal,
  ): Promise<FundContribution[]> =>
    apiGet<FundContribution[]>(
      `/fund/contributions?period=${encodeURIComponent(period)}`,
      { signal },
    ),
}
