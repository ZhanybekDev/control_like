import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import { useDeleteAccount, type Account } from '@/entities/account'

export function DeleteAccountButton({ account }: { account: Account }) {
  const { t } = useTranslation()
  const remove = useDeleteAccount()

  function onClick() {
    if (!window.confirm(t('accounts.delete_confirm', { username: account.username }))) return
    void remove.mutate(account.id)
  }

  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="text-destructive hover:text-destructive"
      aria-label={t('common.delete')}
      disabled={remove.isPending}
      onClick={onClick}
    >
      <Trash2 />
    </Button>
  )
}
