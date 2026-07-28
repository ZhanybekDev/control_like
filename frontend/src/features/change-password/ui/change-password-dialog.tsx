import { KeyRound } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import { useCurrentUser } from '@/entities/session'
import { ChangePasswordForm } from './change-password-form'

// Forced, non-dismissible dialog: a user who logged in with the shared default
// password must set their own before doing anything else. Shown whenever the
// session reports `mustChangePassword`; disappears once it's changed.
export function ChangePasswordDialog() {
  const { data: user } = useCurrentUser()
  const open = user?.mustChangePassword === true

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
        <ChangePasswordForm requireCurrent={false} />
      </DialogContent>
    </Dialog>
  )
}
