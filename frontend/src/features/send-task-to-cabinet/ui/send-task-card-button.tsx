import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Check, Loader2, MessagesSquare, TriangleAlert } from 'lucide-react'
import { cn } from '@/shared/lib'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  useToast,
} from '@/shared/ui'
import { cabinetLabel } from '@/entities/cabinet'
import {
  chatPath,
  useChatMe,
  useSendTaskCard,
  useTaskCardTargets,
} from '@/entities/chat'

/**
 * «Отправить в чат» на странице задачи: карточка уходит в тред с кабинетом
 * исполнителя или выдавшего. Без своего кабинета чата нет — нет и кнопки.
 */
export function SendTaskCardButton({ taskId }: { taskId: number }) {
  const me = useChatMe()
  if (!me.data?.cabinet) return null
  return <SendTaskCardDialog taskId={taskId} />
}

function SendTaskCardDialog({ taskId }: { taskId: number }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const send = useSendTaskCard()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [clientId, setClientId] = useState(() => crypto.randomUUID())
  const targets = useTaskCardTargets(taskId, open)

  const options = targets.data ?? []
  // Чаще всего вариант один — кабинет другой стороны задачи; выбирать его
  // вручную незачем.
  const selectedId = picked ?? (options.length === 1 ? options[0].id : null)
  const selected = options.find((cabinet) => cabinet.id === selectedId) ?? null

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) {
      setPicked(null)
      setClientId(crypto.randomUUID())
      send.reset()
    }
  }

  function submit() {
    if (selected === null) return
    send.mutate(
      { peer: selected.id, taskId, clientId },
      {
        onSuccess: () => {
          const label = cabinetLabel(t, selected)
          toast({
            title: t('chat.sendTaskCard.sent', { label }),
            action: {
              label: t('chat.sendTaskCard.openChat'),
              onSelect: () => navigate(chatPath(selected.number)),
            },
          })
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <MessagesSquare />
          {t('chat.sendTaskCard.trigger')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('chat.sendTaskCard.title')}</DialogTitle>
          <DialogDescription>{t('chat.sendTaskCard.hint')}</DialogDescription>
        </DialogHeader>

        {targets.isLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : targets.isError ? (
          <p className="text-sm text-destructive">{targets.error.message}</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('chat.sendTaskCard.noTargets')}</p>
        ) : (
          <ul role="radiogroup" aria-label={t('chat.sendTaskCard.title')} className="space-y-1">
            {options.map((cabinet) => {
              const checked = cabinet.id === selectedId
              return (
                <li key={cabinet.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => setPicked(cabinet.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors',
                      checked ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted',
                    )}
                  >
                    <span className="flex-1 truncate">
                      {cabinetLabel(t, cabinet)}
                    </span>
                    {checked ? <Check aria-hidden className="size-4 text-primary" /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {send.isError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {send.error.message}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit} disabled={selected === null || send.isPending} aria-busy={send.isPending}>
            {t('chat.sendTaskCard.submit')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
