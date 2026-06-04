import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input, Label } from '@/shared/ui'
import { useCreateAccount } from '@/entities/account'

export function AddAccountForm() {
  const { t } = useTranslation()
  const create = useCreateAccount()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (!name) return
    await create.mutateAsync(
      { username: name, fullName: fullName.trim() || undefined },
      {
        onSuccess: () => {
          setUsername('')
          setFullName('')
        },
      },
    )
  }

  return (
    <>
      <form className="flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={onSubmit}>
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="username">{t('accounts.username')}</Label>
          <Input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t('accounts.username_placeholder')}
          />
        </div>
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="fullName">{t('accounts.full_name')}</Label>
          <Input
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t('accounts.full_name_placeholder')}
          />
        </div>
        <Button type="submit" disabled={create.isPending || !username.trim()}>
          <Plus />
          {create.isPending ? t('accounts.adding') : t('accounts.add')}
        </Button>
      </form>

      {create.isError ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {create.error.message}
        </div>
      ) : null}
    </>
  )
}
