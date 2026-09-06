import { cn } from '@/shared/lib'
import { useTranslation } from 'react-i18next'
import {
  CONTRACT_STATUS_CLASSES,
  CONTRACT_STATUS_LABEL_KEYS,
  type ContractStatus,
} from '@/entities/employment-contract'

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        CONTRACT_STATUS_CLASSES[status],
      )}
    >
      {t(CONTRACT_STATUS_LABEL_KEYS[status])}
    </span>
  )
}
