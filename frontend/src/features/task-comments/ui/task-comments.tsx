import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Send, Trash2, TriangleAlert } from 'lucide-react'
import { Button, Textarea } from '@/shared/ui'
import {
  useAddComment,
  useRemoveComment,
  useTaskComments,
} from '@/entities/task'

function formatMoment(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Flat discussion thread. Polls on an interval, and because the composer holds
// its text in local state a refresh never wipes what is being typed.
export function TaskComments({
  taskId,
  viewerId,
}: {
  taskId: number
  viewerId: number
}) {
  const { t } = useTranslation()
  const comments = useTaskComments(taskId)
  const add = useAddComment(taskId)
  const remove = useRemoveComment(taskId)
  const [text, setText] = useState('')

  const canSend = text.trim().length > 0

  function send() {
    if (!canSend) return
    add.mutate(text.trim(), { onSuccess: () => setText('') })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      send()
    }
  }

  return (
    <section className="flex flex-col gap-4 border-t border-border/70 pt-4">
      <h2 className="text-sm font-medium">{t('tasks.obsuzhdenie')}</h2>

      {comments.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      ) : comments.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {comments.error.message}
        </p>
      ) : (comments.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('tasks.pokaNiktoNeNapisal')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.data?.map((comment) => (
            <li key={comment.id} className="flex flex-col gap-1">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {comment.author.username}
                </span>
                <span>{formatMoment(comment.createdAt)}</span>
                {comment.author.id === viewerId ? (
                  <button
                    type="button"
                    aria-label={t('tasks.deleteComment')}
                    className="text-muted-foreground transition-colors hover:text-destructive"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(comment.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <p className="text-sm whitespace-pre-wrap">{comment.text}</p>
            </li>
          ))}
        </ul>
      )}

      {remove.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {remove.error.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Textarea
          aria-label={t('tasks.comment')}
          placeholder={t('tasks.commentPlaceholder')}
          value={text}
          maxLength={5000}
          rows={2}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {add.isError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {add.error.message}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button size="sm" disabled={!canSend || add.isPending} onClick={send}>
            <Send />
            {add.isPending ? t('common.sending') : t('common.send')}
          </Button>
        </div>
      </div>
    </section>
  )
}
