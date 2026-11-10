import { useEffect, useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { ENV } from '@/shared/config'
import { cn, useNearViewport } from '@/shared/lib'

interface Props {
  id: number
  hasThumbnail: boolean
  className?: string
}

/**
 * Loads the thumbnail via an authenticated fetch (credentials included) and
 * renders it from a blob URL. Unlike a plain `<img src>`, this carries the auth
 * cookie cross-origin, sidestepping the SameSite cookie limitation.
 *
 * The preview is fetched once per post: the backend stores it a single time
 * (only while `thumbnailMime` is empty) and never replaces it, so there is
 * nothing to re-fetch after a refresh. Keying the effect on
 * `commentsCheckedAt` would re-download the blob on every 15-minute cron tick.
 * The `hasThumbnail` false→true transition (preview stored later) still
 * restarts the load.
 *
 * Превью качается, только когда карточка подошла к экрану (с запасом): лента
 * растёт без предела, и грузить сразу все картинки, до которых никто не
 * долистает, — лишние мегабайты и запросы к серверу.
 */
export function MonitoredThumbnail({ id, hasThumbnail, className }: Props) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const placeholderRef = useRef<HTMLDivElement>(null)
  const near = useNearViewport(placeholderRef)

  useEffect(() => {
    if (!hasThumbnail || !near) return

    let active = true
    let created: string | null = null
    const controller = new AbortController()

    const load = async () => {
      try {
        const response = await fetch(
          `${ENV.apiBaseUrl}/monitoring/${id}/thumbnail`,
          { credentials: 'include', signal: controller.signal },
        )
        if (!response.ok) throw new Error(`thumbnail ${response.status}`)
        created = URL.createObjectURL(await response.blob())
        if (active) {
          setObjectUrl(created)
        } else {
          URL.revokeObjectURL(created)
        }
      } catch {
        if (active) setFailed(true)
      }
    }
    void load()

    return () => {
      active = false
      controller.abort()
      if (created) URL.revokeObjectURL(created)
    }
  }, [id, hasThumbnail, near])

  if (!hasThumbnail || failed || !objectUrl) {
    return (
      <div
        ref={placeholderRef}
        className={cn(
          'flex items-center justify-center bg-muted text-muted-foreground',
          className,
        )}
      >
        <ImageOff className="size-8" />
      </div>
    )
  }

  return <img src={objectUrl} alt="" className={cn('object-cover', className)} />
}
