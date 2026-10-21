import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { PushPermissionDenied, PushRegistrationTimeout } from '@/shared/api'
import { Switch } from '@/shared/ui'
import { useWebPush } from '../model/use-web-push'

/**
 * «Уведомления в браузере» — под списком колокольчика. Включаются только по
 * нажатию: без жеста браузер не покажет запрос разрешения. Когда хоть одна
 * вкладка сайта на экране, сервер пушей не шлёт — там будет тост.
 */
export function WebPushToggle() {
  const { t } = useTranslation()
  const push = useWebPush()
  const id = useId()
  if (push.state === 'unavailable') return null

  const hint =
    push.state === 'denied' ? t('notifications.push.denied') : t('notifications.push.hint')
  const error = push.error
  return (
    <div className="space-y-1 px-1 py-0.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0">
          <span className="block text-sm font-medium">{t('notifications.push.label')}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </label>
        <Switch
          id={id}
          checked={push.state === 'on'}
          disabled={push.state === 'loading' || push.state === 'denied' || push.busy}
          onCheckedChange={(checked) => (checked ? push.enable() : push.disable())}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error instanceof PushPermissionDenied
            ? t('notifications.push.notAllowed')
            : error instanceof PushRegistrationTimeout
              ? t('notifications.push.timeout')
              : t('notifications.push.failed', { message: error.message })}
        </p>
      ) : null}
    </div>
  )
}
