import { useTranslation } from 'react-i18next'
import {
  CV_STATUSES,
  CV_STATUS_LABELS,
  useUpdateCvStatus,
  type CvStatus,
} from '@/entities/cv-application'
import { cn } from '@/shared/lib'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// Colour per state so the list scans at a glance.
const STATUS_TONE: Record<CvStatus, string> = {
  new: 'text-primary',
  reviewed: 'text-foreground',
  invited: 'text-emerald-500',
  rejected: 'text-destructive',
}

export function CvStatusSelect({
  id,
  status,
}: {
  id: number
  status: CvStatus
}) {
  const { t } = useTranslation()
  const update = useUpdateCvStatus()

  return (
    <select
      className={cn(selectClass, STATUS_TONE[status])}
      value={status}
      disabled={update.isPending}
      aria-label={t('cvList.status')}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) =>
        update.mutate({ id, status: event.target.value as CvStatus })
      }
    >
      {CV_STATUSES.map((value) => (
        <option key={value} value={value}>
          {CV_STATUS_LABELS[value]}
        </option>
      ))}
    </select>
  )
}
