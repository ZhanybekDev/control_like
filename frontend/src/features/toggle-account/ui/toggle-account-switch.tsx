import { Badge, Switch } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function ToggleAccountSwitch({
  account,
  readOnly = false,
}: {
  account: Account
  readOnly?: boolean
}) {
  const update = useUpdateAccount()

  // Non-admins can't toggle — show the status as a static badge instead.
  if (readOnly) {
    return (
      <Badge
        variant={account.isActive ? 'secondary' : 'outline'}
        className="font-normal"
      >
        {account.isActive ? 'Активен' : 'Выключен'}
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
