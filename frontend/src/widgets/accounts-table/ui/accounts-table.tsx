import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Badge, Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/shared/ui'
import { AccountIdentity, useAccounts, type Account } from '@/entities/account'
import { EditAccountRow } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { ToggleAccountSwitch } from '@/features/toggle-account'

export function AccountsTable() {
  const { t } = useTranslation()
  const { data: accounts, isLoading } = useAccounts()
  const [editingId, setEditingId] = useState<number | null>(null)

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-10 w-full" />
        ))}
      </div>
    )
  }

  if (!accounts || accounts.length === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t('accounts.empty')}</p>
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('accounts.col_account')}</TableHead>
          <TableHead className="w-32">{t('accounts.col_status')}</TableHead>
          <TableHead className="w-40 text-right">{t('accounts.col_actions')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {accounts.map((account: Account) =>
          editingId === account.id ? (
            <TableRow key={account.id}>
              <TableCell colSpan={3}>
                <EditAccountRow account={account} onDone={() => setEditingId(null)} />
              </TableCell>
            </TableRow>
          ) : (
            <TableRow key={account.id}>
              <TableCell>
                <AccountIdentity account={account} />
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <ToggleAccountSwitch account={account} />
                  <Badge variant={account.isActive ? 'secondary' : 'outline'} className="font-normal">
                    {account.isActive ? t('accounts.active') : t('accounts.inactive')}
                  </Badge>
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('common.edit')}
                    onClick={() => setEditingId(account.id)}
                  >
                    <Pencil />
                  </Button>
                  <DeleteAccountButton account={account} />
                </div>
              </TableCell>
            </TableRow>
          ),
        )}
      </TableBody>
    </Table>
  )
}
