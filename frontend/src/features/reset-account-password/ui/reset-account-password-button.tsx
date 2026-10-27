import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  PasswordInput,
} from '@/shared/ui'
import { useResetAccountPassword } from '../model/use-reset-account-password'

const MIN_PASSWORD_LENGTH = 6

export function ResetAccountPasswordButton({
  accountId,
  displayName,
  onSuccess,
}: {
  accountId: number
  displayName: string
  onSuccess?: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const resetPassword = useResetAccountPassword()
  const isValid =
    password.length >= MIN_PASSWORD_LENGTH && password === confirmation

  function close(): void {
    setOpen(false)
    setPassword('')
    setConfirmation('')
    resetPassword.reset()
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!isValid || resetPassword.isPending) return
    resetPassword.mutate(
      { accountId, newPassword: password },
      { onSuccess: () => { close(); onSuccess?.() } },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (resetPassword.isPending) return
      if (nextOpen) setOpen(true)
      else close()
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <KeyRound />
          {t('accountPassword.change')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            {t('accountPassword.title')}
          </DialogTitle>
          <DialogDescription>
            {t('accountPassword.description', { name: displayName })}
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor={`admin-new-password-${accountId}`}>{t('accountPassword.title')}</Label>
            <PasswordInput
              id={`admin-new-password-${accountId}`}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              maxLength={128}
              disabled={resetPassword.isPending}
              autoComplete="new-password"
              autoFocus
              aria-invalid={password.length > 0 && password.length < MIN_PASSWORD_LENGTH}
            />
            {password.length > 0 && password.length < MIN_PASSWORD_LENGTH ? (
              <p className="text-sm text-destructive">{t('accountPassword.minLength')}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`admin-confirm-password-${accountId}`}>
              {t('accountPassword.confirm')}
            </Label>
            <PasswordInput
              id={`admin-confirm-password-${accountId}`}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              maxLength={128}
              disabled={resetPassword.isPending}
              autoComplete="new-password"
              aria-invalid={confirmation.length > 0 && password !== confirmation}
            />
            {confirmation.length > 0 && password !== confirmation ? (
              <p className="text-sm text-destructive">{t('accountPassword.mismatch')}</p>
            ) : null}
          </div>
          {resetPassword.isError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <TriangleAlert className="size-4 shrink-0" />
              {resetPassword.error.message}
            </div>
          ) : null}
          <Button type="submit" disabled={!isValid || resetPassword.isPending}>
            {t(resetPassword.isPending ? 'common.saving' : 'common.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
