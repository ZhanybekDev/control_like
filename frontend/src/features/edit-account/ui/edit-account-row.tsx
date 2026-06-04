import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function EditAccountRow({
  account,
  onDone,
}: {
  account: Account
  onDone: () => void
}) {
  const { t } = useTranslation()
  const update = useUpdateAccount()
  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName ?? '')

  async function save() {
    await update.mutateAsync(
      { id: account.id, payload: { username: username.trim(), fullName: fullName.trim() || undefined } },
      { onSuccess: onDone },
    )
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input value={username} onChange={(e) => setUsername(e.target.value)} className="sm:max-w-48" />
      <Input value={fullName} onChange={(e) => setFullName(e.target.value)} className="sm:max-w-48" />
      <div className="flex gap-2 sm:ml-auto">
        <Button size="sm" onClick={save} disabled={update.isPending || !username.trim()}>
          <Check />
          {t('common.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          <X />
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
