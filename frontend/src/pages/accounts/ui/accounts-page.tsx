import { useTranslation } from 'react-i18next'
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import { AddAccountForm } from '@/features/add-account'
import { AccountsTable } from '@/widgets/accounts-table'

export function AccountsPage() {
  const { t } = useTranslation()
  const { data: accounts } = useAccounts()

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('accounts.title')}</h1>
        <p className="text-muted-foreground">{t('accounts.subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('accounts.add_title')}</CardTitle>
          <CardDescription>{t('accounts.add_desc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <AddAccountForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {t('accounts.list')}
            <Badge variant="secondary" className="font-normal">
              {accounts?.length ?? 0}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AccountsTable />
        </CardContent>
      </Card>
    </section>
  )
}
