import { useState, type FormEvent } from 'react'
import { KeyRound, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@/shared/ui'
import { useChangePassword, useCurrentUser } from '@/entities/session'

const MIN_LENGTH = 6

// Forced, non-dismissible dialog: a user who logged in with the shared default
// password must set their own before doing anything else. Shown whenever the
// session reports `mustChangePassword`; disappears once it's changed.
export function ChangePasswordDialog() {
  const { data: user } = useCurrentUser()
  const change = useChangePassword()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const open = user?.mustChangePassword === true

  const lengthOk = password.length >= MIN_LENGTH
  const matches = password === confirm
  const canSubmit = lengthOk && matches

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    change.mutate(password, {
      onSuccess: () => {
        setPassword('')
        setConfirm('')
      },
    })
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        hideClose
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            Смените пароль
          </DialogTitle>
          <DialogDescription>
            Вы вошли с временным паролем. Задайте новый, чтобы продолжить.
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="new-password">Новый пароль</Label>
            <Input
              id="new-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Минимум 6 символов"
              autoComplete="new-password"
              autoFocus
              aria-invalid={password.length > 0 && !lengthOk}
            />
            {password.length > 0 && !lengthOk ? (
              <p className="text-sm text-destructive">Минимум 6 символов.</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password">Повторите пароль</Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="Ещё раз"
              autoComplete="new-password"
              aria-invalid={confirm.length > 0 && !matches}
            />
            {confirm.length > 0 && !matches ? (
              <p className="text-sm text-destructive">Пароли не совпадают.</p>
            ) : null}
          </div>

          {change.isError ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {change.error.message}
            </div>
          ) : null}

          <Button type="submit" disabled={change.isPending || !canSubmit}>
            {change.isPending ? 'Сохраняю…' : 'Сохранить'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
