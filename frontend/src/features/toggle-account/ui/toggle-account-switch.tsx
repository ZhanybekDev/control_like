import { useTranslation } from 'react-i18next'
import { Badge, Switch } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function ToggleAccountSwitch({
  account,
  readOnly = false,
}: {
  account: Account
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const update = useUpdateAccount()

  // Non-admins can't toggle — show the status as a static badge instead.
  if (readOnly) {
    return (
      <Badge
        variant={account.isActive ? 'secondary' : 'outline'}
        className="font-normal"
      >
        {account.isActive
          ? t('accounts.details.active')
          : t('accounts.details.disabled')}
      </Badge>
    )
  }

  return (
    <Switch
      checked={account.isActive}
      disabled={update.isPending}
      onCheckedChange={(checked) =>
        update.mutate({ id: account.id, payload: { isActive: checked } })
      }
    />
  )
}
