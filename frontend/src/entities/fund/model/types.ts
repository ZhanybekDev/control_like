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
