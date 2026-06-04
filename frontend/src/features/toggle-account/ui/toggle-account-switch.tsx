import { Switch } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function ToggleAccountSwitch({ account }: { account: Account }) {
  const update = useUpdateAccount()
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
