// Настройки сбора: одна сумма и один QR на всю организацию.
// `hasQr` — булев флаг вместо MIME: байты QR живут в БД и отдаются отдельным
// эндпоинтом, та же конвенция, что у `hasAvatar` в Account.
export interface FundSetting {
  amount: number
  hasQr: boolean
}

// Взнос за период. `hasReceipt` — тот же флаг-вместо-байтов, что и `hasQr`.
export interface FundContribution {
  id: number
  accountId: number
  paidAt: string
  hasReceipt: boolean
}
