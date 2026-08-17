import { CalendarClock } from 'lucide-react'
import { Card } from '@/shared/ui'
import { cn, toDisplayDate } from '@/shared/lib'
import {
  CONTRACT_STATUS_LABELS,
  remainingLabel,
  useMyContract,
} from '@/entities/employment-contract'

/**
 * Собственный срок сотрудника на главной.
 *
 * Половина проблемы в том, что о конце контракта не помнит и сам контрактник, —
 * поэтому он видит свой срок каждый раз, когда открывает приложение, а не
 * только в день, когда бот пришлёт напоминание.
 *
 * Без контракта блок не показывается: пустая карточка «контракта нет» ничего не
 * сообщает большинству сотрудников, у которых его и не должно быть.
 */
export function MyContractCard() {
  const { data: contract } = useMyContract()

  if (!contract) return null

  const isExpired = contract.status === 'expired'
  const isExpiring = contract.status === 'expiring'

  return (
    <Card
      className={cn(
        'flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between',
        isExpired && 'border-destructive/50 bg-destructive/5',
        isExpiring && 'border-amber-500/40 bg-amber-500/5',
      )}
    >
      <div className="flex items-center gap-3">
        <CalendarClock
          className={cn(
            'size-5 shrink-0',
            isExpired
              ? 'text-destructive'
              : isExpiring
                ? 'text-amber-400'
                : 'text-muted-foreground',
          )}
        />
        <div>
          <p className="text-sm text-muted-foreground">Контракт</p>
          <p className="font-medium">
            {toDisplayDate(contract.startDate)} —{' '}
            {toDisplayDate(contract.endDate)}
          </p>
        </div>
      </div>

      <div className="sm:text-right">
        <p
          className={cn(
            'font-medium',
            isExpired && 'text-destructive',
            isExpiring && 'text-amber-300',
          )}
        >
          {remainingLabel(contract.status, contract.daysLeft)}
        </p>
        <p className="text-sm text-muted-foreground">
          {isExpired
            ? 'Обратитесь в отдел кадров'
            : CONTRACT_STATUS_LABELS[contract.status]}
        </p>
      </div>
    </Card>
  )
}
