import { useEffect, useState } from 'react'
import { ENV } from '@/shared/config'
import { UserAvatar } from '@/shared/ui'
import type { Account } from '../model/types'

// Loads the avatar via an authenticated fetch (credentials included) and renders
// it from a blob URL — a plain <img src> would not carry the auth cookie
// cross-origin. Re-fetches when the account changes (updatedAt) so a freshly
// uploaded photo replaces the browser-cached one.
function useAvatarUrl(
  account: Pick<Account, 'id' | 'hasAvatar' | 'updatedAt'>,
): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!account.hasAvatar) return
    let active = true
    let created: string | null = null
    const controller = new AbortController()

    void (async () => {
      try {
        const response = await fetch(
          `${ENV.apiBaseUrl}/accounts/${account.id}/avatar`,
          { credentials: 'include', signal: controller.signal },
        )
        if (!response.ok) throw new Error(`avatar ${response.status}`)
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
  }, [account.id, account.hasAvatar, account.updatedAt])

  // Gate on hasAvatar so a removed avatar shows initials immediately, without a
  // synchronous state reset inside the effect.
  return account.hasAvatar ? url : null
}

// An account's avatar: the uploaded photo when present, otherwise name initials.
export function AccountAvatar({
  account,
  className,
  zoomable = false,
}: {
  // Достаточно справочной записи: компоненту нужны только id, признак фото и
  // метка кэша.
  account: Pick<Account, 'id' | 'hasAvatar' | 'updatedAt'> & {
    fullName: string | null
    // Может быть `null`: сотрудник вправе скрыть Instagram от коллег. Тогда
    // инициалы берутся из имени, а при его отсутствии — заглушка.
    username: string | null
  }
  className?: string
  /** Открывать ли фото крупно по нажатию. См. `UserAvatar`. */
  zoomable?: boolean
}) {
  const src = useAvatarUrl(account)
  return (
    <UserAvatar
      name={account.fullName || account.username || '?'}
      src={src}
      className={className}
      zoomable={zoomable}
    />
  )
}
