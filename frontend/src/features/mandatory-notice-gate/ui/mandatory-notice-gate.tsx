import { useTranslation } from 'react-i18next'
import { BellRing, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react'
import { useAckNotice, usePendingNotices } from '@/entities/mandatory-notice'
import { useCurrentUser } from '@/entities/session'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'

/**
 * Обязательное уведомление при входе: модальное окно, которое закрывается
 * только кнопкой «Сделал» — ни крестика, ни Escape, ни клика мимо. Несколько
 * непринятых — по одному, старые первыми; под заголовком — сколько их всего.
 *
 * Ссылка открывается в новой вкладке: само окно остаётся, и после перехода
 * человек возвращается нажать «Сделал».
 *
 * Пока не сменён пароль по умолчанию, окна нет: сначала обязательная смена
 * пароля (`AccountSetupDialog`), два запертых окна друг на друге не нужны.
 */
export function MandatoryNoticeGate() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const { data: pending } = usePendingNotices()
  const ack = useAckNotice()
  const notice = pending?.[0]

  if (notice === undefined || user?.mustChangePassword) return null

  return (
    <Dialog open>
      <DialogContent
        hideClose
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-10">
            <BellRing className="size-5 shrink-0 text-primary" />
            <span className="break-words">{notice.title}</span>
          </DialogTitle>
          <DialogDescription>
            {pending!.length > 1
              ? t('notices.gate.counter', { count: pending!.length })
              : t('notices.gate.required')}
          </DialogDescription>
        </DialogHeader>
        {notice.body !== '' ? (
          <p className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-words text-sm">
            {notice.body}
          </p>
        ) : null}
        {notice.linkUrl !== null ? (
          <Button asChild variant="outline" className="w-full">
            <a href={notice.linkUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              {t('notices.gate.openLink')}
            </a>
          </Button>
        ) : null}
        {ack.error ? (
          <p role="alert" className="text-sm text-destructive">
            {ack.error.message}
          </p>
        ) : null}
        <Button
          className="w-full"
          disabled={ack.isPending}
          onClick={() => ack.mutate(notice.id)}
        >
          {ack.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <CheckCircle2 />
          )}
          {t('notices.gate.done')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
