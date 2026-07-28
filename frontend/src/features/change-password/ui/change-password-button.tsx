import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { ChangePasswordForm } from './change-password-form'

// Voluntary «Сменить пароль» control any user can open at any time (unlike the
// forced first-login dialog). Closes itself once the password is changed.
export function ChangePasswordButton() {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <KeyRound />
          Сменить пароль
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            Сменить пароль
          </DialogTitle>
          <DialogDescription>
            Задайте новый пароль для входа в систему.
          </DialogDescription>
        </DialogHeader>
        <ChangePasswordForm onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
