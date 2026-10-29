import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import type { Account } from '@/entities/account'
import { EditAccountRow } from './edit-account-row'

// Edit form hosted in a modal — used from the accounts table where inline
// editing of a full form does not fit a row.
export function EditAccountDialog({
  account,
  open,
  onOpenChange,
}: {
  account: Account | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Форма длиннее экрана ноутбука: без прокрутки «Сохранить» уходила за край. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('accounts.izmenitPolzovatelya')}</DialogTitle>
          <DialogDescription>
            {account ? `@${account.username}` : 'Пользователь'}
          </DialogDescription>
        </DialogHeader>
        {account ? (
          <EditAccountRow account={account} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
