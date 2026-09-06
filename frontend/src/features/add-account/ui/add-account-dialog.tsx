import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus />
          {t('accounts.add.trigger')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('accounts.add.trigger')}</DialogTitle>
          <DialogDescription>
            {t('accounts.add.hint')}
          </DialogDescription>
        </DialogHeader>
        <AddAccountForm onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
