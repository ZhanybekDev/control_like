import { cn } from '@/shared/lib'
import {
  CONTRACT_STATUS_CLASSES,
  CONTRACT_STATUS_LABELS,
  type ContractStatus,
} from '@/entities/employment-contract'

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        CONTRACT_STATUS_CLASSES[status],
      )}
    >
      {CONTRACT_STATUS_LABELS[status]}
    </span>
  )
}
