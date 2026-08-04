import { useEffect, useState } from 'react'
import { ENV } from '@/shared/config'

// The photo endpoint is admin-only, so it is fetched with credentials and
// inlined. Inlined rather than linked because `window.print()` snapshots the
// document as it stands — a still-loading image prints as an empty frame.
export function useCvPhotoDataUrl(id: number): {
  dataUrl: string | null
  settled: boolean
} {
  const [state, setState] = useState<{ dataUrl: string | null; settled: boolean }>(
    { dataUrl: null, settled: false },
  )

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    void (async () => {
      try {
        const response = await fetch(
          `${ENV.apiBaseUrl}/cv-applications/${id}/photo`,
          { credentials: 'include', signal: controller.signal },
        )
        if (!response.ok) throw new Error(`photo ${response.status}`)
        const blob = await response.blob()
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        })
        if (active) setState({ dataUrl, settled: true })
      } catch {
        // A missing photo must not stop the CV from printing.
        if (active) setState({ dataUrl: null, settled: true })
      }
    })()

    return () => {
      active = false
      controller.abort()
    }
  }, [id])

  return state
}
