import { useState, type FormEvent } from 'react'
import { Loader2, Plus, TriangleAlert } from 'lucide-react'
import { Button, Input, PageContainer } from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { useIsAdmin } from '@/entities/session'
import { isInstagramSessionExpired } from '@/entities/instagram'
import {
  MonitoredPostCard,
  useAddMonitoredPost,
  useMonitoredPosts,
  useRemoveMonitoredPost,
} from '@/entities/monitoring'

export function MonitoringPage() {
  const isAdmin = useIsAdmin()
  const [url, setUrl] = useState('')
  const posts = useMonitoredPosts()
  const add = useAddMonitoredPost()
  const remove = useRemoveMonitoredPost()
  const openInstagramModal = useInstagramModalStore((state) => state.setOpen)

  function onAdd(event: FormEvent) {
    event.preventDefault()
    const value = url.trim()
    if (!value) return
    add.mutate(value, {
      onSuccess: () => {
        // Stay on the list — the new card appears via the invalidated list query.
        setUrl('')
      },
      onError: (error) => {
        if (isInstagramSessionExpired(error)) openInstagramModal(true)
      },
    })
  }

  function onDelete(id: number) {
    if (window.confirm('Удалить пост из мониторинга?')) remove.mutate(id)
  }

  return (
    <PageContainer
      title="Мониторинг"
      description="Отслеживаемые посты Instagram. Вставь ссылку — пост сохранится с превью и лайками, данные можно обновлять."
    >
      {isAdmin ? (
      <div className="space-y-3">
        <form className="flex flex-col gap-3 sm:flex-row" onSubmit={onAdd}>
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="flex-1"
            placeholder="https://www.instagram.com/p/XXXX/"
          />
          <Button type="submit" disabled={add.isPending || !url.trim()}>
            {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            {add.isPending ? 'Добавляю…' : 'Добавить'}
          </Button>
        </form>
        {add.isError ? (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {add.error.message}
          </div>
        ) : null}
      </div>
      ) : null}

      {posts.isPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : posts.isError ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {posts.error.message}
        </div>
      ) : posts.data.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          Пока нет отслеживаемых постов. Добавь первый сверху.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {posts.data.map((post) => (
            <MonitoredPostCard
              key={post.id}
              post={post}
              onDelete={onDelete}
              readOnly={!isAdmin}
            />
          ))}
        </div>
      )}
    </PageContainer>
  )
}
