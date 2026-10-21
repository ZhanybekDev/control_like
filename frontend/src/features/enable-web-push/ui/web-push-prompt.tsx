import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/entities/session'
import { PushRegistrationTimeout } from '@/shared/api'
import { Button } from '@/shared/ui'
import { useWebPush } from '../model/use-web-push'

export function WebPushSync() {
  useWebPush()
  return null
}

export function WebPushPrompt({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const user = useCurrentUser().data
  const push = useWebPush()
  const [dismissedFor, setDismissedFor] = useState<number | null>(null)
  if (!user || push.state !== 'off' || dismissedFor === user.id) return null
  if (!embedded && (user.mustSetPin || user.mustChangePassword || user.missingProfile.length > 0))
    return null
  const offeredKey = `push:offered:${user.id}`
  try {
    if (localStorage.getItem(offeredKey) === 'true') return null
  } catch (error) {
    console.warn('Push: cannot read offer preference', error)
  }
  const dismiss = () => {
    try {
      localStorage.setItem(offeredKey, 'true')
    } catch (error) {
      console.warn('Push: cannot store offer preference', error)
    }
    setDismissedFor(user.id)
  }
  return (
    <aside
      aria-label={t('notifications.push.offerTitle')}
      className="my-3 rounded-lg border bg-muted/40 p-3"
    >
      <p className="text-sm font-medium">{t('notifications.push.offerTitle')}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t('notifications.push.offerBody')}</p>
      <div className="mt-3 flex gap-2">
        <Button type="button" size="sm" disabled={push.busy} onClick={push.enable}>
          {t('notifications.push.enable')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
          {t('notifications.push.later')}
        </Button>
      </div>
      {push.error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {push.error instanceof PushRegistrationTimeout
            ? t('notifications.push.timeout')
            : t('notifications.push.failed', { message: push.error.message })}
        </p>
      ) : null}
    </aside>
  )
}
