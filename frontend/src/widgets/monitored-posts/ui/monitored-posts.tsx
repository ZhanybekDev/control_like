import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button, Input } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useHasPermission } from '@/entities/session'
import {
  MonitoredPostCard,
  useAddMonitoredPost,
  useMonitoredPosts,
  useRemoveMonitoredPost,
  useSyncMonitoredPosts,
  type MonitoredPostMediaType,
} from '@/entities/monitoring'

// Подпись вкладки «Посты» — ключ перевода, «Reels» — имя собственное и не
// переводится ни на один язык.
const TABS: { key: MonitoredPostMediaType; labelKey?: string; label?: string }[] = [
  { key: 'post', labelKey: 'monitoring.posts' },
  { key: 'reel', label: 'Reels' },
]

// Monitored posts block (modal body on the monitoring dashboard): the add form
// and a one-click sync of the org account's posts and comments through the
// official API (admin), plus the tracked media split into «Посты» / «Reels» tabs.
export function MonitoredPosts() {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('monitoring.manage')
  const [url, setUrl] = useState('')
  const [tab, setTab] = useState<MonitoredPostMediaType>('post')
  const posts = useMonitoredPosts()
  const add = useAddMonitoredPost()
  const sync = useSyncMonitoredPosts()
  const remove = useRemoveMonitoredPost()

  function onAdd(event: FormEvent) {
    event.preventDefault()
    const value = url.trim()
    if (!value) return
    add.mutate(value, {
      onSuccess: () => {
        // Stay on the list — the new card appears via the invalidated list query.
        setUrl('')
      },
    })
  }

  // Добавление и синхронизация идут только через официальный API: их ошибки
  // показываются текстом под формой, диалог cookie-сессии здесь ни при чём.
  function onSync() {
    sync.mutate()
  }

  function onDelete(id: number) {
    if (window.confirm(t('monitoring.deletePostConfirm'))) remove.mutate(id)
  }

  const all = posts.data ?? []
  const counts = {
    post: all.filter((p) => p.mediaType === 'post').length,
    reel: all.filter((p) => p.mediaType === 'reel').length,
  }
  // Server returns newest-first (by Instagram publish date); render as-is.
  const visible = all.filter((p) => p.mediaType === tab)

  return (
    <div className="space-y-4">
      {isAdmin ? (
        <div className="space-y-3">
          <form
            className="flex flex-col gap-3 sm:flex-row"
            onSubmit={onAdd}
          >
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className="flex-1"
              placeholder="https://www.instagram.com/p/XXXX/"
            />
            <Button type="submit" disabled={add.isPending || !url.trim()}>
              {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              {add.isPending ? t('common.adding') : t('common.add')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onSync}
              disabled={sync.isPending}
              title={t('monitoring.syncHint')}
            >
              {sync.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <RefreshCw />
              )}
              {sync.isPending ? t('monitoringPost.refreshing') : t('monitoring.syncFromInstagram')}
            </Button>
          </form>
          {add.isError ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {add.error.message}
            </div>
          ) : null}
          {sync.isError ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {sync.error.message}
            </div>
          ) : null}
          {sync.isSuccess ? (
            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">
                {t('monitoring.syncResult', {
                  count: sync.data.imported,
                  skipped: sync.data.skipped,
                  seen: sync.data.seen,
                })}
              </p>
              {sync.data.failed > 0 ? (
                <p className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                  <TriangleAlert className="size-4 shrink-0" />
                  {t('monitoring.syncFailed', { count: sync.data.failed })}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex gap-1 rounded-lg border p-1">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              tab === key
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

      {posts.isPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : posts.isError ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {posts.error.message}
        </div>
      ) : visible.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          {tab === 'reel'
            ? t('monitoring.noReels')
            : t('monitoring.noPosts')}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((post) => (
            <MonitoredPostCard
              key={post.id}
              post={post}
              onDelete={onDelete}
              readOnly={!isAdmin}
            />
          ))}
        </div>
      )}
    </div>
  )
}
