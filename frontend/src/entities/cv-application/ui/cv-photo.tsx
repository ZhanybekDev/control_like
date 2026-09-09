import { useEffect, useState } from 'react'
import { ENV } from '@/shared/config'
import { UserAvatar } from '@/shared/ui'

// Loads the candidate's photo through an authenticated fetch and renders it from
// a blob URL — a plain <img src> would not carry the auth cookie, and the photo
// endpoint is admin-only. Same approach as AccountAvatar.
function useCvPhotoUrl(id: number): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let created: string | null = null
    const controller = new AbortController()

    void (async () => {
      try {
        const response = await fetch(
          `${ENV.apiBaseUrl}/cv-applications/${id}/photo`,
          { credentials: 'include', signal: controller.signal },
        )
        if (!response.ok) throw new Error(`photo ${response.status}`)
        created = URL.createObjectURL(await response.blob())
        if (active) setUrl(created)
        else URL.revokeObjectURL(created)
      } catch {
        if (active) setUrl(null)
      }
    })()

    return () => {
      active = false
      controller.abort()
      if (created) URL.revokeObjectURL(created)
    }
  }, [id])

  return url
}

// The photo attached to a questionnaire; falls back to the candidate's initials
// while loading or if the image cannot be fetched.
export function CvPhoto({
  id,
  name,
  className,
  zoomable = false,
}: {
  id: number
  name: string
  className?: string
  /** Открывать ли фото крупно по нажатию. См. `UserAvatar`. */
  zoomable?: boolean
}) {
  const src = useCvPhotoUrl(id)
  return (
    <UserAvatar
      name={name}
      src={src}
      className={className}
      zoomable={zoomable}
    />
  )
}
