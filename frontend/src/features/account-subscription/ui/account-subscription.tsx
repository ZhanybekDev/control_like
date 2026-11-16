import { Check, HelpCircle, Loader2, RefreshCw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge, Button } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useInstagramModalStore } from '@/shared/store'
import { isInstagramSessionExpired } from '@/entities/instagram'
import { useRefreshAccountSubscription, type Account } from '@/entities/account'

type StatusKey = 'yes' | 'no' | 'unknown'

const STATUS: Record<
  StatusKey,
  { labelKey: string; icon: typeof Check; className: string }
> = {
  yes: {
    labelKey: 'accounts.details.subscribed',
    icon: Check,
    className: 'text-foreground',
  },
  no: {
    labelKey: 'accounts.details.notSubscribed',
    icon: X,
    className: 'text-destructive',
  },
  unknown: {
    labelKey: 'accounts.details.notChecked',
    icon: HelpCircle,
    className: 'text-muted-foreground',
  },
}

function statusKey(isSubscribed: boolean | null): StatusKey {
  if (isSubscribed === true) return 'yes'
  if (isSubscribed === false) return 'no'
  return 'unknown'
}

// Subscription status badge + a point-wise "Обновить" button that re-checks
// only this account's follow status against the target.
export function AccountSubscription({
  account,
  readOnly = false,
}: {
  account: Account
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const refresh = useRefreshAccountSubscription()
  const openInstagramModal = useInstagramModalStore((state) => state.setOpen)

  const meta = STATUS[statusKey(account.isSubscribed)]
  const Icon = meta.icon

  function onRefresh() {
    refresh.mutate(account.id, {
      onError: (error) => {
        if (isInstagramSessionExpired(error)) openInstagramModal(true)
      },
    })
  }

  const showError =
    refresh.isError && !isInstagramSessionExpired(refresh.error)

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        {/* Fixed width so the refresh button lines up across rows regardless of
            which status label (Подписан / Не подписан / Не проверено) is shown. */}
        <Badge
          variant={account.isSubscribed ? 'secondary' : 'outline'}
          className={cn('w-32 font-normal', meta.className)}
        >
          <Icon />
          {t(meta.labelKey)}
        </Badge>
        {readOnly ? null : (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('monitoring.refreshSubscription')}
            title={t('monitoring.refreshSubscription')}
            onClick={onRefresh}
            disabled={refresh.isPending}
          >
            {refresh.isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
          </Button>
        )}
      </div>
      {showError ? (
        <p className="text-xs text-destructive">{refresh.error.message}</p>
      ) : null}
    </div>
  )
}
