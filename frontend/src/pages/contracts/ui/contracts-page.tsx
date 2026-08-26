import { useMemo } from 'react'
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
      label: 'Просрочены',
      value: counts.expired,
      // Красный только здесь: если подсветить им же «истекает», глаз перестанет
      // отличать «решить в этом месяце» от «человек уже работает без договора».
      accent: counts.expired > 0 ? 'border-destructive/50 text-destructive' : '',
    },
    { label: 'Истекают', value: counts.expiring, accent: counts.expiring > 0 ? 'border-amber-500/40 text-amber-300' : '' },
    { label: 'Действуют', value: counts.active, accent: '' },
    { label: 'Всего', value: counts.total, accent: '' },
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
  return (
    <PageContainer
      title="Контракты"
      description="Срочные контракты сотрудников. Система напомнит о сроке заранее и будет напоминать каждый день, пока просроченный контракт не продлят или не расторгнут."
      actions={
        <ContractFormDialog
          mode={{ kind: 'create' }}
          trigger={
            <Button>
              <Plus />
              Оформить контракт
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
