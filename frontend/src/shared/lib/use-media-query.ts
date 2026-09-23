import { useCallback, useSyncExternalStore } from 'react'

/**
 * Подписка на медиазапрос: истина, пока он выполняется.
 *
 * Внешнее хранилище, а не состояние с эффектом: первый рендер уже знает
 * ответ, и разметка не перескакивает из одного вида в другой после монтирования.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  const read = useCallback(() => window.matchMedia(query).matches, [query])
  return useSyncExternalStore(subscribe, read, read)
}
