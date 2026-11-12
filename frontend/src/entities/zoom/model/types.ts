/** Подключение Zoom. Секрет сюда не попадает — сервер его не отдаёт. */
export interface ZoomStatus {
  configured: boolean
  accountId: string | null
  clientId: string | null
  lastError: string | null
}

export interface ZoomCredentialsPayload {
  accountId: string
  clientId: string
  clientSecret: string
}
