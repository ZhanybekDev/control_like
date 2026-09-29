import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export const CHAT_LIST_PATH = '/chats'

interface ThreadEntryState {
  fromChatList: true
}

/**
 * С чем открывать тред: если переход прямо со списка тредов, «назад» в треде
 * вернётся к нему шагом по истории, а не новой записью.
 */
export function threadEntryState(currentPath: string): ThreadEntryState | undefined {
  return currentPath === CHAT_LIST_PATH ? { fromChatList: true } : undefined
}

function openedFromList(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'fromChatList' in state &&
    state.fromChatList === true
  )
}

/**
 * «Назад» из треда к списку. Открыт со списка — шаг назад по истории: иначе
 * каждая стрелка добавляла бы запись, и системное «назад» возвращало бы в тред.
 * Открыт из уведомления, со страницы задачи или по ссылке — тред в истории
 * меняется на список, и «назад» браузера ведёт туда, откуда пришли.
 */
export function useBackToChatList(): () => void {
  const navigate = useNavigate()
  const fromList = openedFromList(useLocation().state)
  return useCallback(() => {
    if (fromList) navigate(-1)
    else navigate(CHAT_LIST_PATH, { replace: true })
  }, [fromList, navigate])
}
