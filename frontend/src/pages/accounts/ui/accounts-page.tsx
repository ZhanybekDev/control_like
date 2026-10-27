import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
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
import { useSubdivisionHierarchy } from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import { AddAccountDialog } from '@/features/add-account'
import {
  AccountsFilterPanel,
  matchesAccountFilters,
  useAccountsFilters,
} from '@/features/filter-accounts'
import { AccountsTable } from '@/widgets/accounts-table'
import { SubmissionsDialog } from '@/widgets/submissions-review'

export function AccountsPage() {
  const { t } = useTranslation()
  const { data: accounts } = useAccounts()
  const isAdmin = useHasPermission('accounts.manage')
  const hierarchy = useSubdivisionHierarchy()
  const { filters, setRegion, setSubdivision, setPosition, setSecondedTo } = useAccountsFilters()

  // Счётчик в шапке считает по фильтрам слева, но без поиска: поиск живёт в
  // таблице и своё число показывает сам, в подписи пагинации.
  const visibleCount = useMemo(
    () =>
      (accounts ?? []).filter((account) =>
        matchesAccountFilters(account, filters, hierarchy.data),
      ).length,
    [accounts, filters, hierarchy.data],
  )

  return (
    <PageContainer
      title={t('accounts.title')}
      description={t('accounts.subtitle')}
    >
      <div className="space-y-4">
        <AccountsFilterPanel
          filters={filters}
          onRegionChange={setRegion}
          onSubdivisionChange={setSubdivision}
          onPositionChange={setPosition}
          onSecondedToChange={setSecondedTo}
        />

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {t('accounts.list')}
              <Badge variant="secondary" className="font-normal">
                {visibleCount}
              </Badge>
            </CardTitle>
            <CardAction className="flex flex-wrap items-center gap-2">
              {isAdmin ? <SubmissionsDialog /> : null}
              {isAdmin ? <AddAccountDialog /> : null}
            </CardAction>
          </CardHeader>
          <CardContent>
            <AccountsTable filters={filters} />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  )
}
