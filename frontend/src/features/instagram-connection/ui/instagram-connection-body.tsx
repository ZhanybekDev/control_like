import { KeyRound } from 'lucide-react'
import { Button, DialogClose } from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import { useInstagramStatus } from '@/entities/instagram'

// Instagram status block (modal body on the monitoring dashboard): the full
// status text and an admin "Обновить cookie" button. The cookie-update modal
// itself is mounted app-wide in AppLayout — opening it closes this dialog.
export function InstagramConnectionBody() {
  const isAdmin = useHasPermission('monitoring.manage')
  const status = useInstagramStatus()
  const openCookieModal = useInstagramModalStore((state) => state.setOpen)
  const kind = status.data?.status

  const detail =
    kind === 'ok'
      ? `Сессия активна${status.data?.username ? ` — @${status.data.username}` : ''}. Проверки лайков и подписок работают.`
      : kind === 'expired'
        ? 'Сессия истекла. Запущен автоматический вход — индикатор может позеленеть сам в течение нескольких минут. Если нет, обнови сессию вручную.'
        : (status.data?.message ?? 'Статус подключения к Instagram.')

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{detail}</p>
      {isAdmin ? (
        <DialogClose asChild>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openCookieModal(true)}
          >
            <KeyRound />
            Обновить cookie
          </Button>
        </DialogClose>
      ) : null}
    </div>
  )
}
