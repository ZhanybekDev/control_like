import { lazy, Suspense, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { MediaViewerProps } from './media-lightbox'

// Просмотрщик с плеером весит сотни килобайт, а нужен, только когда фото или
// видео открыли, — он грузится по первому открытию, а не с приложением.
const MediaLightbox = lazy(() => import('./media-lightbox'))

/**
 * Просмотр фото и видео на весь экран. После первого открытия просмотрщик
 * остаётся смонтированным, чтобы закрытие шло его собственной анимацией.
 */
export function MediaViewer(props: MediaViewerProps) {
  const [requested, setRequested] = useState(false)
  if (props.index !== null && !requested) setRequested(true)
  if (!requested) return null
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
          <Loader2 aria-hidden className="size-8 animate-spin text-white/80" />
        </div>
      }
    >
      <MediaLightbox {...props} />
    </Suspense>
  )
}
