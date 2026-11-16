import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { Button, Label, PasswordInput } from '@/shared/ui'
import { useChangePassword } from '@/entities/session'

const MIN_LENGTH = 6

// Shared body for both the forced first-login dialog and the voluntary
// «Сменить пароль» dialog: a new password + confirmation, validated and
// submitted. `onSuccess` lets a dismissible wrapper close itself.
// `requireCurrent` is false for the forced first-login change (only new +
// confirm), true for a voluntary change (also asks the current password).
export function ChangePasswordForm({
  onSuccess,
  requireCurrent = true,
}: {
  onSuccess?: () => void
  requireCurrent?: boolean
}) {
  const { t } = useTranslation()
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const currentOk = !requireCurrent || current.length > 0
  const lengthOk = password.length >= MIN_LENGTH
  const matches = password === confirm
  const canSubmit = currentOk && lengthOk && matches

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    change.mutate(
      {
        currentPassword: requireCurrent ? current : undefined,
        newPassword: password,
      },
      {
        onSuccess: () => {
          setCurrent('')
          setPassword('')
          setConfirm('')
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      {requireCurrent ? (
        <div className="space-y-1.5">
          <Label htmlFor="current-password">{t('password.tekuschiyParol')}</Label>
          <PasswordInput
            id="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            placeholder={t('password.current')}
            autoComplete="current-password"
            autoFocus
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="new-password">{t('instagram.passwordHint')}</Label>
        <PasswordInput
          id="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={t('password.minLength')}
          autoComplete="new-password"
          autoFocus={!requireCurrent}
          aria-invalid={password.length > 0 && !lengthOk}
        />
        {password.length > 0 && !lengthOk ? (
          <p className="text-sm text-destructive">{t('password.minimumSimvolov')}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirm-password">{t('setup.povtoriteParol')}</Label>
        <PasswordInput
          id="confirm-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          placeholder={t('password.repeat')}
          autoComplete="new-password"
          aria-invalid={confirm.length > 0 && !matches}
        />
        {confirm.length > 0 && !matches ? (
          <p className="text-sm text-destructive">{t('setup.paroliNeSovpadayut')}</p>
        ) : null}
      </div>

      {change.isError ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {change.error.message}
        </div>
      ) : null}

      <Button type="submit" disabled={change.isPending || !canSubmit}>
        {change.isPending ? t('common.saving') : t('common.save')}
      </Button>
    </form>
  )
}
