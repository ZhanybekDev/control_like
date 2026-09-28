import { createContext, useContext } from 'react'

export type ToastVariant = 'default' | 'destructive'

export interface ToastInput {
  title: string
  description?: string
  variant?: ToastVariant
  /**
   * Сколько миллисекунд держать. Без значения — по виду: у ошибки времени
   * больше, её читают, а не замечают.
   */
  duration?: number
  /**
   * Кнопка в тосте — например, «Открыть» у уведомления о сообщении. Нажатие
   * закрывает тост.
   */
  action?: { label: string; onSelect: () => void }
}

export interface ToastApi {
  /** Показать сообщение. Возвращает идентификатор — им же его можно погасить. */
  toast: (input: ToastInput) => number
  dismiss: (id: number) => void
}

/**
 * Отдельный файл от `toast.tsx` намеренно: правило `react-refresh` ругается на
 * модуль, экспортирующий и компоненты, и что-то ещё, — а горячая перезагрузка
 * провайдера тостов ломала бы их очередь на каждом сохранении.
 */
export const ToastContext = createContext<ToastApi | null>(null)

/**
 * Доступ к тостам.
 *
 * Падает, если провайдер не смонтирован, а не молчит: тост, который никуда не
 * показался, — это потерянное сообщение пользователю, и узнать о нём нужно на
 * первом же запуске, а не из жалобы.
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (api === null) {
    throw new Error('useToast: нет <ToastProvider> выше по дереву')
  }
  return api
}
