// Настройки сбора на дни рождения для одного подразделения.
// `hasQr` — булев флаг вместо MIME: байты QR живут в БД и отдаются отдельным
// эндпоинтом, та же конвенция, что у `hasAvatar` в Account.
export interface FundSetting {
  pssiName: string
  amount: number
  hasQr: boolean
}

export interface UpdateFundSettingPayload {
  pssiName: string
  amount: number
}

// Взнос за период. `hasReceipt` — тот же флаг-вместо-байтов, что и `hasQr`.
export interface FundContribution {
  id: number
  accountId: number
  paidAt: string
  hasReceipt: boolean
}
