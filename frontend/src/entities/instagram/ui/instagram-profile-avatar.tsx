import { useEffect, useState } from 'react'
import { ENV } from '@/shared/config'
import { UserAvatar } from '@/shared/ui'

/**
 * Аватар аккаунта компании. CDN Instagram не отдаёт картинки чужим страницам,
 * поэтому фото идёт через бэкенд — авторизованным `fetch` (кука уходит и при
 * разных origin фронта и API) и показывается из blob URL. Нет фото или не
 * загрузилось — инициалы.
 *
 * `version` — время снятия профиля на сервере: сменилось, значит фото могло
 * обновиться, и его надо перекачать.
 */
export function InstagramProfileAvatar({
  name,
  hasPicture,
  version,
  className,
}: {
  name: string
  hasPicture: boolean
  version: string | null
  className?: string
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!hasPicture) return
    let created: string | null = null
    const controller = new AbortController()
    fetch(`${ENV.apiBaseUrl}/instagram/graph/profile/picture`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return
        created = URL.createObjectURL(await response.blob())
        setObjectUrl(created)
      })
      // Сбой загрузки фото — не ошибка страницы: остаются инициалы.
      .catch(() => undefined)
    return () => {
      controller.abort()
      if (created) URL.revokeObjectURL(created)
      setObjectUrl(null)
    }
  }, [hasPicture, version])

  return (
    <UserAvatar
      name={name}
      src={hasPicture ? objectUrl : null}
      className={className}
    />
  )
}
