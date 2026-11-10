import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PlugZap, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button, Skeleton } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useInstagramModalStore, type InstagramModalTab } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import {
  InstagramProfileAvatar,
  useInstagramProfile,
  useInstagramStatus,
  type InstagramStatusKind,
} from '@/entities/instagram'

const NUMBER_FORMAT = new Intl.NumberFormat('ru-RU')

// Счётчик в духе профиля Instagram: число жирным, подпись в нужной форме.
// `null` — Instagram число не отдал: прочерк, а не ноль.
function Stat({
  value,
  labelKey,
}: {
  value: number | null
  labelKey: string
}) {
  const { t } = useTranslation()
  return (
    <span className="whitespace-nowrap">
      <span className="font-semibold tabular-nums">
        {value === null ? '—' : NUMBER_FORMAT.format(value)}
      </span>{' '}
      <span className="text-muted-foreground">
        {t(labelKey, { count: value ?? 0 })}
      </span>
    </span>
  )
}

// Цвет точки на кнопке подключения: cookie-сессия жива — зелёная, иначе — красная.
const STATUS_DOT: Record<InstagramStatusKind, string> = {
  ok: 'bg-emerald-500',
  expired: 'bg-destructive',
  error: 'bg-destructive',
}

/**
 * Единственная кнопка подключения Instagram на странице — под никнеймом, только
 * для администратора. Открывает общее окно подключения (автовход, cookie,
 * официальный API) сразу на той вкладке, которую сейчас надо чинить: API не
 * подключён или с ошибкой — «Официальный API», протухла cookie-сессия —
 * «Автовход». Точка — статус cookie-сессии.
 */
function ConnectionButton({
  graphConnected,
  graphBroken,
}: {
  graphConnected: boolean
  graphBroken: boolean
}) {
  const { t } = useTranslation()
  const openConnection = useInstagramModalStore((state) => state.setOpen)
  const status = useInstagramStatus()
  const kind = status.data?.status
  const tab: InstagramModalTab =
    graphConnected && !graphBroken && kind && kind !== 'ok' ? 'auto' : 'graph'

  return (
    <Button size="sm" variant="outline" onClick={() => openConnection(true, tab)}>
      {graphConnected ? <RefreshCw /> : <PlugZap />}
      {graphConnected ? t('monitoring.connection') : t('monitoring.profile.connect')}
      {kind ? (
        <span
          className={cn('size-2 rounded-full', STATUS_DOT[kind])}
          aria-label={t(`monitoring.status.${kind}`)}
          role="img"
        />
      ) : null}
    </Button>
  )
}

/**
 * Шапка страницы «Мониторинг» в виде профиля Instagram: аватар, никнейм, имя
 * и счётчики аккаунта компании из официального API.
 *
 * `actions` — кнопки справа (проверка подписок сотрудников): виджет не знает,
 * что в них, их собирает страница.
 */
export function InstagramProfileHeader({ actions }: { actions?: ReactNode }) {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('monitoring.manage')
  const profile = useInstagramProfile()
  const data = profile.data
  const displayName = data?.username ?? 'Instagram'

  return (
    <section className="flex flex-col gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:gap-8 sm:p-6">
      {profile.isPending ? (
        <Skeleton className="size-20 shrink-0 rounded-full sm:size-24" />
      ) : (
        // Кольцо-градиент — узнаваемый «сторис»-обод аватара Instagram.
        <div className="shrink-0 self-start rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[3px] sm:self-center">
          <div className="rounded-full bg-card p-[3px]">
            <InstagramProfileAvatar
              name={displayName}
              hasPicture={data?.hasPicture ?? false}
              version={data?.fetchedAt ?? null}
              className="size-20 rounded-full text-xl sm:size-24"
            />
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-3">
        {profile.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-5 w-72 max-w-full" />
          </div>
        ) : (
          <>
            {profile.isError ? (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span className="break-words">{profile.error.message}</span>
              </p>
            ) : data?.configured ? (
              <>
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-semibold">@{data.username}</h2>
                  {data.name ? (
                    <p className="truncate text-sm text-muted-foreground">{data.name}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm sm:text-base">
                  <Stat value={data.mediaCount} labelKey="monitoring.profile.posts" />
                  <Stat
                    value={data.followersCount}
                    labelKey="monitoring.profile.followers"
                  />
                  <Stat
                    value={data.followsCount}
                    labelKey="monitoring.profile.following"
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('monitoring.profile.notConnected')}
              </p>
            )}
            {isAdmin ? (
              <ConnectionButton
                graphConnected={profile.isError || data?.configured === true}
                graphBroken={profile.isError}
              />
            ) : null}
          </>
        )}
      </div>

      {actions ? (
        <div className="flex shrink-0 flex-wrap gap-2 sm:self-start">{actions}</div>
      ) : null}
    </section>
  )
}
