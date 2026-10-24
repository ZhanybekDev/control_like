import { apiPost } from '@/shared/api'
import { announceObservedSessionChange } from '@/shared/config'
import type { MiniAppSession } from '../model/session'

/**
 * Обмен подписи Telegram на куку сессии Mini App. Дальше все запросы — те же,
 * что у сайта: сервер узнаёт человека по куке, а scope токена не пускает его
 * дальше КПД, заданий и чатов.
 */
export async function openMiniAppSession(initData: string): Promise<MiniAppSession> {
  announceObservedSessionChange()
  try {
    return await apiPost<MiniAppSession>('/miniapp/session', { initData })
  } finally {
    announceObservedSessionChange(true)
  }
}
