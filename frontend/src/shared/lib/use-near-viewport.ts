import { useEffect, useState, type RefObject } from 'react'

/**
 * Истина, как только элемент хотя бы раз оказался в пределах `margin` от
 * видимой области окна, и дальше остаётся истиной.
 *
 * Для отложенной отрисовки длинных страниц: блок далеко за экраном показывает
 * заглушку нужной высоты и строит содержимое, только когда до него дошла
 * прокрутка. «Однажды и навсегда» — чтобы содержимое не пересоздавалось при
 * прокрутке туда-обратно и высота страницы не прыгала.
 *
 * Без `IntersectionObserver` (jsdom в тестах, старые движки) — сразу истина:
 * лучше отрисовать всё, чем не отрисовать ничего.
 */
export function useNearViewport(
  ref: RefObject<Element | null>,
  margin = '800px',
): boolean {
  const [near, setNear] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )

  useEffect(() => {
    if (near) return
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: `${margin} 0px` },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near, ref, margin])

  return near
}
