import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button, PageContainer } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useContracts } from '@/entities/employment-contract'
import { ContractFormDialog } from '@/features/manage-contracts'
import { ContractsTable } from '@/widgets/contracts-table'

// Плитки считаются из того же списка, который уже загружен для таблицы:
// отдельный эндпойнт сводки был бы вторым источником тех же чисел и вторым
// поводом им разойтись.
function Counters() {
  const { t } = useTranslation()
  const { data: contracts } = useContracts()

  const counts = useMemo(() => {
    const rows = contracts ?? []
    return {
      expired: rows.filter((row) => row.status === 'expired').length,
      expiring: rows.filter((row) => row.status === 'expiring').length,
      active: rows.filter((row) => row.status === 'active').length,
      total: rows.length,
    }
  }, [contracts])

  const tiles = [
    {
      label: t('contracts.tiles.expired'),
      value: counts.expired,
      // Красный только здесь: если подсветить им же «истекает», глаз перестанет
      // отличать «решить в этом месяце» от «человек уже работает без договора».
      accent: counts.expired > 0 ? 'border-destructive/50 text-destructive' : '',
    },
    { label: t('contracts.tiles.expiring'), value: counts.expiring, accent: counts.expiring > 0 ? 'border-amber-500/40 text-amber-700 dark:text-amber-300' : '' },
    { label: t('contracts.tiles.active'), value: counts.active, accent: '' },
    { label: t('contracts.tiles.total'), value: counts.total, accent: '' },
  ]

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className={cn('rounded-xl border px-4 py-3', tile.accent)}
        >
          <p className="text-2xl font-semibold tabular-nums">{tile.value}</p>
          <p className="text-xs text-muted-foreground">{tile.label}</p>
        </div>
      ))}
    </div>
  )
}

export function ContractsPage() {
  const { t } = useTranslation()
  return (
    <PageContainer
      title={t('contracts.title')}
      description={t('contracts.subtitle')}
      actions={
        <ContractFormDialog
          mode={{ kind: 'create' }}
          trigger={
            <Button>
              <Plus />
              {t('contracts.oformitKontrakt')}
            </Button>
          }
        />
      }
    >
      <div className="space-y-6">
        <Counters />
        <ContractsTable />
      </div>
    </PageContainer>
  )
}
