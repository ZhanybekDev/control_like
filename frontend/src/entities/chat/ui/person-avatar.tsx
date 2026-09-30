import { apiUrl } from '@/shared/api'
import { UserAvatar } from '@/shared/ui'

/**
 * Аватар участника чата. Фото отдаётся тем же origin, что и сайт, поэтому
 * обычный `<img>` с кукой сессии — и браузер кэширует его сам, сколько бы
 * сообщений одного автора ни было на экране.
 */
export function PersonAvatar({
  person,
  className,
}: {
  person: { name: string; accountId: number | null; hasAvatar: boolean }
  className?: string
}) {
  const src =
    person.hasAvatar && person.accountId !== null
      ? apiUrl(`/accounts/${person.accountId}/avatar`)
      : null
  return <UserAvatar name={person.name} src={src} className={className} />
}
