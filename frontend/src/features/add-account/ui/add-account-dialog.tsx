import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { AddAccountForm } from './add-account-form'

export function AddAccountDialog() {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus />
          Добавить пользователя
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Добавить пользователя</DialogTitle>
          <DialogDescription>
            Укажи username (без @), имя и телефон.
          </DialogDescription>
        </DialogHeader>
        <AddAccountForm onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
