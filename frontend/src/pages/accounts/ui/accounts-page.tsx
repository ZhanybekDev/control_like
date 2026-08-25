import {
  Badge,
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
  PageContainer,
} from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import { useHasPermission } from '@/entities/session'
import { AddAccountDialog } from '@/features/add-account'
import { AccountsTable } from '@/widgets/accounts-table'
import { SubmissionsDialog } from '@/widgets/submissions-review'

export function AccountsPage() {
  const { data: accounts } = useAccounts()
  const isAdmin = useHasPermission('accounts.manage')

  return (
    <PageContainer
      title="Пользователи"
      description="Список пользователей: ФИО, ПССИ, должность, дата рождения."
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            Список
            <Badge variant="secondary" className="font-normal">
              {accounts?.length ?? 0}
            </Badge>
          </CardTitle>
          <CardAction className="flex flex-wrap items-center gap-2">
            {isAdmin ? <SubmissionsDialog /> : null}
            {isAdmin ? <AddAccountDialog /> : null}
          </CardAction>
        </CardHeader>
        <CardContent>
          <AccountsTable />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
