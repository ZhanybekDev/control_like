import { Skeleton } from '@/shared/ui'
import { useTranslation } from 'react-i18next'
import { AccountAvatar, useAccounts } from '@/entities/account'
import { useHasPermission } from '@/entities/session'
import { AccountSubscription } from '@/features/account-subscription'
import { CopyNonSubscribersButton } from '@/features/subscribe-reminder'

// Follow-check block (modal body on the monitoring dashboard): every active user
// with their subscription status and a point-wise "Проверить" (admin only), plus
// the non-subscribers reminder. Checks hit Instagram per user, so they are manual.
export function SubscriptionCheck() {
  const { t } = useTranslation()
  const { data: accounts, isLoading } = useAccounts()
  const isAdmin = useHasPermission('accounts.manage')
  const active = (accounts ?? []).filter((account) => account.isActive)

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <CopyNonSubscribersButton />
      </div>
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-10 w-full" />
          ))}
        </div>
      ) : active.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('monitoring.netAktivnyhPolzovateley')}
        </p>
      ) : (
        <ul className="max-h-[55vh] divide-y divide-border/60 overflow-y-auto rounded-lg border">
          {active.map((account) => (
            <li key={account.id} className="flex items-center gap-3 px-3 py-2">
              <AccountAvatar account={account} className="size-8 text-xs" zoomable />
              <span className="flex min-w-0 flex-1 flex-col">
                {account.fullName ? (
                  <span className="truncate text-sm font-medium">
                    {account.fullName}
                  </span>
                ) : null}
                <span className="truncate text-xs text-muted-foreground">
                  @{account.username}
                </span>
              </span>
              <AccountSubscription account={account} readOnly={!isAdmin} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
