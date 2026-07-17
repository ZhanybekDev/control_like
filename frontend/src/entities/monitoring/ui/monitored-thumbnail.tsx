import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { ENV } from '@/shared/config'
import { cn } from '@/shared/lib'

interface Props {
  id: number
  hasThumbnail: boolean
  // Changes when the post is refreshed (lastCheckedAt) so a new blob is fetched
  // instead of the browser-cached one.
  version: string | null
  className?: string
}

/**
 * Loads the thumbnail via an authenticated fetch (credentials included) and
 * renders it from a blob URL. Unlike a plain `<img src>`, this carries the auth
 * cookie cross-origin and re-fetches when `version` changes — sidestepping both
 * the SameSite cookie limitation and stale-cache after a refresh.
 */
export function MonitoredThumbnail({ id, hasThumbnail, version, className }: Props) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!hasThumbnail) return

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
  }, [id, hasThumbnail, version])

  if (!hasThumbnail || failed || !objectUrl) {
    return (
      <div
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
