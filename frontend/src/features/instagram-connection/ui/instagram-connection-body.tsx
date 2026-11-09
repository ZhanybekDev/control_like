import { KeyRound, PlugZap, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, DialogClose } from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import {
  useInstagramGraphStatus,
  useInstagramStatus,
} from '@/entities/instagram'

// Строка статуса официального API. Рисуется только для администратора:
// статус закрыт правом `monitoring.manage`, и сотрудник получил бы 403.
function GraphStatusRow() {
  const { t } = useTranslation()
  const status = useInstagramGraphStatus(true)
  const openModal = useInstagramModalStore((state) => state.setOpen)

  const text = status.isError
    ? status.error.message
    : status.data?.configured && status.data.username
      ? t('instagram.graphStatusConnected', { username: status.data.username })
      : status.data
        ? t('instagram.graphStatusNotConnected')
        : null

  return (
    <div className="space-y-3 border-t border-border/70 pt-4">
      {text ? <p className="text-sm text-muted-foreground">{text}</p> : null}
      {status.data?.refreshError ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span className="break-words">
            {t('instagram.graphRefreshError', {
              error: status.data.refreshError,
            })}
          </span>
        </p>
      ) : null}
      {status.data?.lastError ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span className="break-words">
            {t('instagram.graphLastError', { error: status.data.lastError })}
          </span>
        </p>
      ) : null}
      {/* Тело живёт внутри диалога плитки: без закрытия он остался бы открытым
          под диалогом подключения. */}
      <DialogClose asChild>
        <Button
          variant="outline"
          size="sm"
          onClick={() => openModal(true, 'graph')}
        >
          <PlugZap />
          {t('instagram.graphConnect')}
        </Button>
      </DialogClose>
    </div>
  )
}

// Instagram status block (modal body on the monitoring dashboard): the full
// status text and an admin "Обновить cookie" button, plus the official API row
// for admins. The connection modal itself is mounted app-wide in AppLayout —
// opening it closes this dialog.
export function InstagramConnectionBody() {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('monitoring.manage')
  const status = useInstagramStatus()
  const openCookieModal = useInstagramModalStore((state) => state.setOpen)
  const kind = status.data?.status

  const detail =
    kind === 'ok'
      ? status.data?.username
        ? t('instagram.sessionActiveAs', { username: status.data.username })
        : t('instagram.sessionActive')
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
            {t('instagram.obnovitCookie')}
          </Button>
        </DialogClose>
      ) : null}
      {isAdmin ? <GraphStatusRow /> : null}
    </div>
  )
}
